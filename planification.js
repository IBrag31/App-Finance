"use strict";

const financeAccounts = () => JSON.parse(financeStore.getItem("finance_comptes") || "[]");
const financeSchedules = () => JSON.parse(financeStore.getItem("finance_echeances") || "[]");
const financeLabel = name => String(name || "").normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const financeCents = amount => Math.round(Number(amount) * 100);
const financeDate = row => dateImportFinance(String(row.date || ""))?.date || "";

function accountOptionsFinance(selected) {
  return '<option value="">Sans compte</option>' + financeAccounts().map(account =>
    `<option value="${escapeFinance(account.id)}" ${String(account.id) === String(selected) ? "selected" : ""}>${escapeFinance(account.nom)}</option>`).join("");
}

function monthControlsFinance(month) {
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return {lastDay, end: month + "-" + String(lastDay)};
}

const occurrenceFinance = budgetOccurrenceDate;
const occurrenceKeyFinance = budgetOccurrenceKey;

function reconcileCandidatesFinance(schedule, date, rows, cents = budgetCents(schedule.montant)) {
  return rows.filter(row => {
    const posted = financeDate(row);
    return !row.rapprochement && posted && String(row.compteId) === String(schedule.compteId)
      && Math.abs(Date.parse(posted) - Date.parse(date)) <= 5 * 86400000
      && (budgetKind(schedule) === "variable" || budgetCents(row.montant) === cents);
  }).sort((a, b) => {
    const score = row => 2 * Number(financeLabel(row.nom) === financeLabel(schedule.nom)) +
      Number(budgetCents(row.montant) === cents);
    return score(b) - score(a);
  });
}

function financeProjection(account, end, schedules, credits, expenses, asOf = getDateAujourdhui(), scenario) {
  return budgetForecast({account, through: end, asOf, schedules, credits: financeExternal(credits),
    expenses: financeExternal(expenses), scenario, ledger: financeLedger(),
    goals: window.objectifsEpargne, dateOf: financeDate, label: financeLabel});
}

function forecastFinance(account, end, schedules, credits, expenses) {
  const projection = financeProjection(account, end, schedules, credits, expenses, end);
  return projection ? projection.forecast / 100 : null;
}

function recurringFinance(expenses) {
  const groups = new Map();
  for (const row of expenses) {
    const posted = financeDate(row), label = financeLabel(row.nom);
    if (!posted || !label || Number(row.montant) <= 0) continue;
    const key = JSON.stringify([String(row.compteId || ""), label, financeCents(row.montant)]);
    if (!groups.has(key)) groups.set(key, new Map());
    groups.get(key).set(posted.slice(0, 7), {...row, posted});
  }
  const recurring = [];
  for (const months of groups.values()) {
    const ordered = [...months.values()].sort((a, b) => b.posted.localeCompare(a.posted));
    if (ordered.length < 3) continue;
    const latest = ordered[0];
    const [year, month] = latest.posted.split("-").map(Number);
    const expected = offset => new Date(Date.UTC(year, month - 1 - offset, 1)).toISOString().slice(0, 7);
    if (ordered[1].posted.startsWith(expected(1)) && ordered[2].posted.startsWith(expected(2))) recurring.push(latest);
  }
  return recurring;
}

function financePlannerForm(title, body, save) {
  openModal(title, `<form id="finance-planner-form">${body}
    <button class="action-btn-liquid">Enregistrer</button><p role="status"></p></form>`);
  const form = document.getElementById("finance-planner-form");
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button:not([type="button"])');
    button.disabled = true;
    try {
      await save(new FormData(form));
      refreshApp();
      closeModal();
    } catch (error) {
      form.querySelector("p").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function editFinanceAccount(account) {
  const usages = Object.entries(financeAccountRoles).map(([key, label]) =>
    `<option value="${key}" ${(account?.usage || "courant") === key ? "selected" : ""}>${label}</option>`).join("");
  financePlannerForm(account ? "Modifier le compte" : "Ajouter un compte", `
    <label>Nom <input class="modal-input" name="nom" maxlength="80" required value="${escapeFinance(account?.nom)}"></label>
    <label>Usage <select class="modal-input" name="usage">${usages}</select></label>
    <label>Solde de fin de journée (€) <input class="modal-input" name="solde" type="number" step="0.01" required value="${escapeFinance(account?.solde)}"></label>
    <label>Date du solde <input class="modal-input" name="date" type="date" required value="${account?.date || getDateAujourdhui()}"></label>`,
  async data => {
    const nom = data.get("nom").trim(), solde = Number(data.get("solde")), date = data.get("date");
    if (!nom || !finiteFinance(solde) || !validDateFinance(date)) throw Error("Compte invalide");
    const accounts = financeAccounts();
    const usage = data.get("usage");
    if (!Object.hasOwn(financeAccountRoles, usage)) throw Error("Usage invalide.");
    const updated = {...account, id: account?.id || financeId(), nom, solde, date, usage};
    await financeStore.write({finance_comptes: JSON.stringify(account
      ? accounts.map(item => item.id === account.id ? updated : item) : [...accounts, updated])});
  });
}

const budgetMonths = Array.from({length: 12}, (_, i) =>
  new Intl.DateTimeFormat("fr-FR", {month: "short", timeZone: "UTC"}).format(new Date(Date.UTC(2024, i, 1))));

function financeScheduleFrequencyFields(schedule, defaultFrequency) {
  const frequency = schedule ? budgetFrequency(schedule) : defaultFrequency;
  const monthGrid = (name, selected = []) => budgetMonths.map((label, index) =>
    `<label><input type="checkbox" name="${name}" value="${index + 1}" ${selected.includes(index + 1) ? "checked" : ""}> ${label}</label>`).join("");
  return `<label>Fréquence <select name="frequence" class="modal-input">${Object.entries(budgetFrequencies).map(([key, title]) =>
    `<option value="${key}" ${key === frequency ? "selected" : ""}>${title}</option>`).join("")}</select></label>
    <div data-custom-months hidden><fieldset><legend>Mois prélevés</legend><div class="balance-month-grid">${monthGrid("moisActifs", schedule?.moisActifs)}</div></fieldset></div>
    <details><summary>Mois exclus chaque année</summary><div class="balance-month-grid">${monthGrid("moisExclus", schedule?.moisExclus)}</div></details>`;
}

function editFinanceSchedule(schedule, suggestion, defaultKind = "fixe") {
  if (!financeAccounts().length) {
    editFinanceAccount();
    return;
  }
  const selected = schedule || suggestion;
  const date = schedule?.date || suggestion?.date || (suggestion ? getMoisBudget() + "-" + String(Math.min(
    Number(suggestion.posted.slice(8)), monthControlsFinance(getMoisBudget()).lastDay)).padStart(2, "0") : getDateAujourdhui());
  const kindOptions = Object.entries(budgetKinds).map(([kind, label]) =>
    `<option value="${kind}" ${kind === (schedule ? budgetKind(schedule) : defaultKind) ? "selected" : ""}>${label}</option>`).join("");
  const categoryOptions = [...new Set([...(selected?.categorie ? [selected.categorie] : []), ...getCategoriesFinance()])]
    .map(cat => `<option value="${escapeFinance(cat)}" ${cat === selected?.categorie ? "selected" : ""}>${escapeFinance(balancePlainLabel(cat))}</option>`).join("");
  const iconOptions = Object.entries(continuityIcons).map(([key, row]) =>
    `<option value="${key}" ${key === selected?.icone ? "selected" : ""}>${row[0]}</option>`).join("");
  const frequency = defaultKind === "credit" || Boolean(suggestion) ? "mensuelle" : "ponctuelle";
  const goalOptions = (window.objectifsEpargne || []).map(goal =>
    `<option value="${escapeFinance(goal.id)}" ${String(goal.id) === schedule?.objectifId ? "selected" : ""}>${escapeFinance(goal.nom)}</option>`).join("");
  financePlannerForm(schedule ? "Modifier la règle" : defaultKind === "credit" ? "Ajouter un financement" : "Planifier un mouvement", `
    <label>Libellé <input class="modal-input" name="nom" maxlength="120" required value="${escapeFinance(selected?.nom)}"></label>
    <label>Compte <select class="modal-input" name="compteId" required>${accountOptionsFinance(selected?.compteId ?? balanceState.account)}</select></label>
    <label>Type <select class="modal-input" name="nature">${kindOptions}</select></label>
    <label>Montant de référence (€) <input class="modal-input" name="montant" type="number" min="0.01" step="0.01" required value="${escapeFinance(selected?.montant)}"></label>
    <label>Début <input class="modal-input" name="date" type="date" required value="${escapeFinance(date)}"></label>
    <label>Jour du prélèvement <input class="modal-input" name="jour" type="number" min="1" max="31" value="${schedule?.jour || ""}" placeholder="Jour de la date de début"></label>
    <label>Catégorie <select class="modal-input" name="categorie"><option value="">Sans catégorie</option>${categoryOptions}</select></label>
    <label>Icône <select class="modal-input" name="icone"><option value="">Icône de catégorie</option>${iconOptions}</select></label>
    <label>Dernière échéance <input class="modal-input" name="fin" type="date" value="${escapeFinance(schedule?.fin)}"></label>
    <label>Quote-part personnelle (%) <input class="modal-input" name="quotePart" type="number" min="0" max="100" step="0.01" required value="${schedule?.quotePart ?? suggestion?.quotePart ?? (suggestion?.commun ? 50 : 100)}"></label>
    <label>Objectif d’épargne <select class="modal-input" name="objectifId"><option value="">Aucun</option>${goalOptions}</select></label>
    ${financeScheduleFrequencyFields(schedule, frequency)}
    <label><input name="historique" type="checkbox" ${schedule?.estimation === "historique" ? "checked" : ""}> Estimer le montant d’après l’historique</label>
    <label><input name="confirmee" type="checkbox" ${schedule?.confirmee ? "checked" : ""}> Montant de référence confirmé</label>`,
  async data => {
    const updated = {
      ...schedule, id: schedule?.id || financeId(), nom: data.get("nom").trim(), compteId: data.get("compteId"),
      montant: Number(data.get("montant")), date: data.get("date"), mensuelle: data.get("frequence") === "mensuelle",
      frequence: data.get("frequence"), ...(data.get("jour") ? {jour: Number(data.get("jour"))} : {jour: null}),
      moisActifs: data.getAll("moisActifs").map(Number), moisExclus: data.getAll("moisExclus").map(Number),
      categorie: data.get("categorie"), icone: data.get("icone"),
      nature: data.get("nature"), fin: data.get("fin"), quotePart: Number(data.get("quotePart")),
      objectifId: data.get("objectifId"), estimation: data.has("historique") ? "historique" : "manuel",
      confirmee: data.has("confirmee")
    };
    if (!updated.nom || !finiteFinance(updated.montant) || updated.montant <= 0 || !validDateFinance(updated.date) ||
      !financeAccounts().some(account => String(account.id) === updated.compteId)) throw Error("Échéance invalide");

    validateBudgetSchedule(updated);
    const schedules = financeSchedules();
    const linked = schedule && [...window.depensesDetail, ...window.revenusDetail].filter(row => hasScheduleFinance(row, schedule));
    if (linked?.length && (String(schedule.compteId) !== updated.compteId ||
      budgetIncome(budgetKind(schedule)) !== budgetIncome(updated.nature) ||
      linked.some(row => {
        const original = JSON.parse(row.rapprochement)[1];
        return budgetOccurrenceDate(updated, budgetMonth(original)) !== original;
      }))) throw Error("Cette modification supprimerait une échéance rapprochée.");
    await financeStore.write({finance_echeances: JSON.stringify(schedule
      ? schedules.map(item => item.id === schedule.id ? updated : item) : [...schedules, updated])});
  });
  const form = document.getElementById("finance-planner-form");
  const sync = () => { form.querySelector("[data-custom-months]").hidden = form.elements.frequence.value !== "personnalisee"; };
  form.elements.frequence.addEventListener("change", sync);
  sync();
}

function hasScheduleFinance(row, schedule) {
  return typeof row.rapprochement === "string" && row.rapprochement.startsWith(
    "[" + JSON.stringify(String(schedule.id)) + ",");
}

async function linkFinanceTransaction(row, key) {
  row.rapprochement = key;
  try {
    await saveAll();
    refreshApp();
    closeModal();
  } catch (error) {
    showToast(error.message);
  }
}

function plannerRowFinance(container, title, detail, actions) {
  const row = document.createElement("li");
  const description = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  const subtitle = document.createElement("small");
  subtitle.textContent = detail;
  description.append(strong, subtitle);
  row.appendChild(description);
  for (const [label, action] of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = action;
    row.appendChild(button);
  }
  container.appendChild(row);
}

function showFinanceReconciliation(schedule, date, original = date, cents) {
  const key = occurrenceKeyFinance(schedule, original);
  const rows = financeExternal(budgetIncome(budgetKind(schedule)) ? window.revenusDetail : window.depensesDetail);
  const candidates = reconcileCandidatesFinance(schedule, date, rows, cents);
  openModal("Rapprocher l’échéance", '<ul id="finance-matches" class="finance-list"></ul>');
  const list = document.getElementById("finance-matches");
  if (!candidates.length) plannerRowFinance(list, "Aucune opération compatible", "Compte et date à ±5 jours. Le montant doit aussi correspondre pour les échéances non variables.", []);
  for (const row of candidates) {
    plannerRowFinance(list, row.nom, financeDate(row) + " · " + euro(Number(row.montant)),
      [["Associer", () => {
        if (row.rapprochement || rows.some(item => item.rapprochement === key)) return;
        linkFinanceTransaction(row, key);
      }]]);
  }
}

let financeScenario = null;

function editFinanceScenario() {
  financePlannerForm("Simuler une dépense exceptionnelle", `
    <label>Compte <select class="modal-input" name="compteId" required>${accountOptionsFinance(financeScenario?.compteId)}</select></label>
    <label>Date <input class="modal-input" name="date" type="date" required value="${escapeFinance(financeScenario?.date || getDateAujourdhui())}"></label>
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0.01" required value="${escapeFinance(financeScenario?.montant)}"></label>`,
  async data => {
    const scenario = {compteId: data.get("compteId"), date: data.get("date"), montant: Number(data.get("montant"))};
    const account = financeAccounts().find(item => String(item.id) === scenario.compteId);
    if (!account || !validDateFinance(scenario.date) || scenario.date <= account.date ||
      !finiteFinance(scenario.montant) || scenario.montant <= 0) throw Error("Choisissez une date après le solde de référence et un montant positif");
    financeScenario = scenario;
  });
}

function clearFinanceScenario() {
  financeScenario = null;
  refreshApp();
}

async function saveFinanceOccurrence(event, override, following = false) {
  const schedules = financeSchedules();
  const schedule = schedules.find(row => row.id === event.schedule.id);
  if (!schedule) throw Error("Cette règle a été retirée");
  const allActual = [...window.depensesDetail, ...window.revenusDetail];
  if (allActual.some(row => row.rapprochement === event.key)) throw Error("Cette échéance est déjà rapprochée.");
  if (override?.exclue && event.date <= getDateAujourdhui() && allActual.some(row =>
    String(row.compteId) === String(schedule.compteId) && financeDate(row) === event.date &&
    budgetCents(row.montant) === event.cents && financeLabel(row.nom) === financeLabel(schedule.nom))) {
    throw Error("Un débit potentiel doit être vérifié avant d’exclure cette échéance.");
  }
  const exceptions = {...schedule.exceptions};
  const revisions = {...schedule.revisions};
  if (following) {
    for (const date of Object.keys(revisions)) if (date >= event.original) delete revisions[date];
    revisions[event.original] = {montant: override.montant, confirmee: override.confirmee};
    delete exceptions[event.original];
    if (override.date !== event.date) exceptions[event.original] = override;
  } else if (override) exceptions[event.original] = override;
  else if (event.excluded && exceptions[event.original]) {
    const {exclue, ...rest} = exceptions[event.original];
    exceptions[event.original] = rest;
    if (rest.date === event.original && !rest.exclusionConservee) delete exceptions[event.original];
    else delete rest.exclusionConservee;
  } else delete exceptions[event.original];
  const updated = {...schedule, exceptions, revisions};
  validateBudgetSchedule(updated);
  await financeStore.write({finance_echeances: JSON.stringify(schedules.map(row => row.id === updated.id ? updated : row))});
}

function editFinanceOccurrence(event) {
  const saved = event.schedule.exceptions?.[event.original];
  financePlannerForm("Modifier cette échéance", `
    <label>Date <input class="modal-input" name="date" type="date" required value="${escapeFinance(event.date)}"></label>
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0.01" required value="${event.cents / 100}"></label>
    <label><input name="confirmee" type="checkbox" ${event.status === "confirmé" ? "checked" : ""}> Montant confirmé</label>
    ${budgetFrequency(event.schedule) !== "ponctuelle" ? '<label>Modifier <select name="portee" class="modal-input"><option value="one">Uniquement cette échéance</option><option value="future">Son montant et celui des suivantes</option></select></label>' : ""}
    ${saved ? '<label><input name="reset" type="checkbox"> Rétablir la règle</label>' : ""}`,
  async data => saveFinanceOccurrence(event, data.has("reset") ? null : {
    date: data.get("date"), montant: Number(data.get("montant")), confirmee: data.has("confirmee")
  }, !data.has("reset") && data.get("portee") === "future"));
}

async function toggleFinanceOccurrence(event) {
  try {
    const current = event.schedule.exceptions?.[event.original];
    await saveFinanceOccurrence(event, event.excluded ? null : {...current, date: event.date,
      montant: event.cents / 100, confirmee: event.status === "confirmé", exclue: true, exclusionConservee: Boolean(current)});
    refreshApp();
  } catch (error) {
    showToast(error.message);
  }
}

function importFinanceTempo(event) {
  financePickFile(".json,application/json", async text => {
    const entry = budgetReadTempo(text);
    if (entry.date !== event.date) throw Error("Le fichier doit correspondre à la date de cette échéance");
    await saveFinanceOccurrence(event, {...entry, confirmee: false, source: "edf-tempo"});
    refreshApp();
    showToast("Estimation EDF Tempo appliquée à cette échéance");
  });
}

function renderFinancePlanner() {
  const month = getMoisBudget();
  const {end} = monthControlsFinance(month);
  const today = getDateAujourdhui();
  const anchor = today.startsWith(month) ? today : month + "-01";
  const accounts = financeAccounts(), schedules = financeSchedules();
  syncBalanceFilters(accounts);
  renderFinanceFlows(accounts);
  const credits = financeExternal(window.revenusDetail), expenses = financeExternal(window.depensesDetail);
  const balances = document.getElementById("finance-balances");
  const calendar = document.getElementById("finance-calendar");
  const repeats = document.getElementById("finance-recurring");
  const scenarioLabel = document.getElementById("finance-scenario-status");
  balances.replaceChildren();
  calendar.replaceChildren();
  repeats.replaceChildren();
  scenarioLabel.textContent = financeScenario ? "Simulation active pour " + financeScenario.date + " · " +
    euro(financeScenario.montant) : "";
  document.getElementById("finance-scenario-clear").hidden = !financeScenario;
  if (!accounts.length) plannerRowFinance(balances, "Ajoutez un compte", "Indiquez un solde de référence pour calculer la prévision.", []);
  const projections = new Map();
  for (const account of accounts) {
    const scenario = financeScenario?.compteId === String(account.id) ? financeScenario : null;
    const project = through => financeProjection(account, through, schedules, credits, expenses, today, scenario);
    const monthly = project(end);
    const annual = project(month.slice(0, 4) + "-12-31");
    const cycle = budgetSalaryCycle(schedules, account.id, anchor, credits, financeDate);
    const cycleResult = cycle && project(cycle.end);
    const money = cents => euro(cents / 100);
    const risk = monthly?.overdraft || cycleResult?.overdraft || annual?.overdraft;
    projections.set(String(account.id), {monthly, risk});
    const current = project(today);
    const card = document.createElement("li");
    card.className = "balance-bank-card";
    const role = financeAccountRoles[account.usage || "courant"];
    card.innerHTML = `<button type="button" class="balance-bank-open">
      <span class="balance-bank-name">${balanceIcon(account.usage === "epargne" ? "save" : "bank")}${escapeFinance(account.nom)}</span>
      <span>${escapeFinance(role || "Compte")}</span>
      <span>Solde réel <strong>${current?.real == null ? "—" : money(current.real)}</strong></span>
      <span>Fin du mois <strong>${monthly ? money(monthly.forecast) : "—"}</strong></span>
      ${risk ? `<span class="balance-warning">Risque de découvert le ${risk}</span>` : ""}</button>`;
    card.querySelector("button").onclick = () => {
      openModal(account.nom, '<ul class="finance-list" id="balance-account-detail"></ul>');
      const list = document.getElementById("balance-account-detail");
      for (const [label, value] of [
        ["Solde de référence · " + account.date, euro(account.solde)], ["Budget libre", monthly ? money(monthly.free) : "—"],
        ["Prévision de fin d’année", annual ? money(annual.forecast) : "—"],
        ["Minimum prévisionnel", monthly ? money(monthly.minimum) : "—"],
        ["Budget libre du cycle salarial", cycleResult ? money(cycleResult.free) : "—"]
      ]) plannerRowFinance(list, label, value, []);
      plannerRowFinance(list, "Actions", "", [["Mouvements", () => showFinanceAccountMovements(account)],
        ["Contrôler le solde", () => showFinanceStatement(account)], ["Modifier", () => editFinanceAccount(account)]]);
    };
    balances.append(card);
  }
  const history = budgetActualRows(credits, expenses, financeDate).filter(row => row.date <= today);
  const events = budgetOccurrences(schedules, month + "-01", end, history, financeLabel);
  const posted = new Map([...credits, ...expenses].filter(row => row.rapprochement).map(row => [row.rapprochement, row]));
  const financings = renderFinanceCredits(schedules, accounts, expenses, today);
  const completed = new Map([...posted].filter(([, row]) => financeDate(row) && financeDate(row) <= today));
  renderFinanceIntelligence(budgetInsights({accounts, projections, financings, events, posted: completed}));
  const calendarRows = [];
  for (const event of events.filter(item => balanceAccountMatches(item.schedule.compteId))) {
    const {schedule, date, original, cents, nature, key} = event;
    const linked = posted.get(key);
    const account = accounts.find(row => String(row.id) === String(schedule.compteId));
    const actions = linked ? [["Annuler le lien", () => linkFinanceTransaction(linked, "")]]
      : event.excluded ? [["Rétablir", () => toggleFinanceOccurrence(event)]] : [["Rapprocher", () => showFinanceReconciliation(schedule, date, original, cents)],
        ["Cette échéance", () => editFinanceOccurrence(event)]];
    if (!linked && !event.excluded && budgetFrequency(schedule) !== "ponctuelle") actions.push(["Exclure ce mois-ci", () => toggleFinanceOccurrence(event)]);
    if (!linked && !event.excluded && nature === "variable") actions.push(["Importer EDF Tempo", () => importFinanceTempo(event)]);
    actions.push(["Modifier la règle", () => editFinanceSchedule(schedule)]);
    actions.push(["Retirer", async () => {
      if ([...window.depensesDetail, ...window.revenusDetail].some(row => hasScheduleFinance(row, schedule))) {
        showToast("Annulez les rapprochements avant de retirer cette règle.");
        return;
      }
      if (!confirm("Retirer cette règle et toutes ses échéances ?")) return;
      try {
        await financeStore.write({finance_echeances: JSON.stringify(financeSchedules().filter(item => item.id !== schedule.id))});
        refreshApp();
      } catch (error) {
        showToast(error.message);
      }
    }]);
    const status = budgetChargeStatus(event, linked, today, financeDate);
    const sum = linked ? Number(linked.montant) : cents / 100;
    calendarRows.push({date, name: schedule.nom, icon: schedule.icone || financeCategoryIcon(schedule.categorie), detail: [account?.nom, schedule.categorie ? balancePlainLabel(schedule.categorie) : budgetKinds[nature], euro(sum), status,
      !budgetIncome(nature) && event.personal !== cents ? "Part prévue " + euro(event.personal / 100) : ""].filter(Boolean).join(" · "), actions});
  }
  const listedLinks = new Set(events.map(event => event.key));
  for (const entry of budgetActualRows(credits, expenses, financeDate)) {
    if (!entry.date.startsWith(month) || listedLinks.has(entry.link) || !balanceAccountMatches(entry.account)) continue;
    const kind = entry.income ? "Revenu" : budgetKinds[entry.row.type] || "Dépense courante";
    calendarRows.push({date: entry.date, name: entry.name, detail: kind + " · " + euro(entry.cents / 100), actions: [["Modifier", () => entry.income ? modifierRevenu(entry.row) : modifierDepense(window.depensesDetail.indexOf(entry.row))]]});
  }
  for (const entry of financeLedger()) {
    if (!entry.date.startsWith(month) || !balanceAccountMatches(entry.account)) continue;
    const account = accounts.find(row => sameFinanceId(row.id, entry.account));
    const transfer = financeTransfers().find(row => row.id === entry.id);
    calendarRows.push({date: entry.date, name: entry.name, detail: [account?.nom, balanceMoney(entry.cents),
      entry.settled ? "Constaté" : "Prévu"].filter(Boolean).join(" · "),
      actions: transfer ? [["Voir le virement", () => editFinanceTransfer(transfer)]] : []});
  }
  if (!calendarRows.length) plannerRowFinance(calendar, "Aucun mouvement pour ce mois", "", []);
  let dayList, previous;
  for (const row of calendarRows.sort((a, b) => a.date.localeCompare(b.date))) {
    if (row.date !== previous) {
      const day = document.createElement("li");
      const details = document.createElement("details");
      details.id = "balance-day-" + row.date;
      details.open = true;
      const title = document.createElement("summary");
      title.textContent = balanceDateLabel(row.date);
      dayList = document.createElement("ul");
      dayList.className = "finance-list balance-day-list";
      details.append(title, dayList);
      day.append(details);
      calendar.append(day);
      previous = row.date;
    }
    plannerRowFinance(dayList, row.name || "Opération", row.detail, row.actions);
    if (row.icon) dayList.lastElementChild.querySelector("strong").insertAdjacentHTML("afterbegin", balanceIcon(row.icon));
  }
  const recurring = recurringFinance(expenses);
  if (!recurring.length) plannerRowFinance(repeats, "Aucun motif sur trois mois consécutifs", "", []);
  for (const row of recurring) {
    plannerRowFinance(repeats, row.nom, euro(Number(row.montant)) + " par mois",
      [["Planifier", () => editFinanceSchedule(null, row)]]);
  }
}

function transactionFieldsFinance(row, credit) {
  const date = row ? financeDate(row) : (credit ? "" : getDateAujourdhui());
  return `<label>Compte <select id="finance-transaction-account" class="modal-input">${accountOptionsFinance(row?.compteId ?? balanceState.account)}</select></label>
    <label>Date de l’opération <input id="finance-transaction-date" class="modal-input" type="date" value="${escapeFinance(date)}"></label>`;
}

function readTransactionFieldsFinance(row, credit) {
  const compteId = document.getElementById("finance-transaction-account").value;
  const date = document.getElementById("finance-transaction-date").value;
  if ((date && !validDateFinance(date)) || (compteId && !date) || (!credit && !row && !date)) {
    showToast("Renseignez une date d’opération valide.");
    return null;
  }
  // Conserver l’horodatage historique des imports Apple lors d’une modification.
  return {compteId, date: row?.date && date === financeDate(row) ? row.date : date};
}
