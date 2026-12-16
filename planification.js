"use strict";

const financeAccounts = () => JSON.parse(financeStore.getItem("finance_comptes") || "[]");
const financeSchedules = () => JSON.parse(financeStore.getItem("finance_echeances") || "[]");
const financeLabel = name => String(name || "").normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const financeCents = amount => Math.round(Number(amount) * 100);
const financeDate = row => dateImportFinance(String(row.date || ""))?.date || "";

function accountOptionsFinance(selected, external = false) {
  return '<option value="">Sans compte</option>' + (external
    ? `<option value="externe" ${selected === "externe" ? "selected" : ""}>Compte externe non suivi</option>` : "") + financeAccounts().map(account =>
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

function financeProjection(account, end, schedules, credits, expenses, asOf = getDateAujourdhui(), scenario, extraLedger = []) {
  return budgetForecast({account, through: end, asOf, schedules, credits: financeExternal(credits),
    expenses: financeExternal(expenses), scenario, ledger: [...financeLedger(), ...extraLedger,
      ...financeContributionLegs(financeContributions(), financeTransfers(), account.date, end)],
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
    if (ordered[1].posted.startsWith(expected(1)) && ordered[2].posted.startsWith(expected(2))) recurring.push({...latest,observations:ordered});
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
      const afterSave = await save(new FormData(form));
      refreshApp();
      closeModal();
      if (typeof afterSave === "function") afterSave();
    } catch (error) {
      form.querySelector('p[role="status"]').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function editFinanceAccount(account, jointDefault = false) {
  const usages = Object.entries(financeAccountRoles).map(([key, label]) =>
    `<option value="${key}" ${(account?.usage || "courant") === key ? "selected" : ""}>${label}</option>`).join("");
  const foyer = financeHousehold(account);
  const owner = foyer?.participants.find(person => person.id === foyer.proprietaireId);
  const partner = foyer?.participants.find(person => person.id !== foyer.proprietaireId);
  financePlannerForm(account ? "Modifier le compte" : "Ajouter un compte", `
    <label>Nom <input class="modal-input" name="nom" maxlength="80" required value="${escapeFinance(account?.nom)}"></label>
    <label>Propriété <select class="modal-input" name="propriete"><option value="personnel">Compte personnel</option>
      <option value="joint" ${financeJoint(account) || jointDefault ? "selected" : ""}>Compte joint</option></select></label>
    <label>Usage <select class="modal-input" name="usage">${usages}</select></label>
    <label>Solde de fin de journée (€) <input class="modal-input" name="solde" type="number" step="0.01" value="${escapeFinance(account?.solde)}"></label>
    <label>Date du solde <input class="modal-input" name="date" type="date" required value="${account?.date || getDateAujourdhui()}"></label>
    <fieldset data-joint-fields><legend>Configuration du foyer</legend>
      <label>Établissement <input class="modal-input" name="banque" maxlength="100" value="${escapeFinance(account?.banque)}"></label>
      <label>Votre nom <input class="modal-input" name="owner" maxlength="80" value="${escapeFinance(owner?.nom)}"></label>
      <label>Autre participant <input class="modal-input" name="partner" maxlength="80" value="${escapeFinance(partner?.nom)}"></label>
      <label>Votre quote-part (%) <input class="modal-input" name="part" type="number" min="0" max="100" step=".01" value="${owner ? owner.part / 100 : ""}"></label>
      <label>Seuil d’alerte (€) <input class="modal-input" name="seuil" type="number" min="0" step=".01" value="${account?.seuil ?? ""}"></label>
      <label>Découvert autorisé (€) <input class="modal-input" name="decouvert" type="number" min="0" step=".01" value="${account?.decouvert ?? ""}"></label>
      <p>Un solde de référence vide rend la prévision du compte indisponible.</p>
    </fieldset>`,
  async data => {
    const nom = data.get("nom").trim(), date = data.get("date");
    const joint = data.get("propriete") === "joint";
    const solde = data.get("solde") === "" ? null : Number(data.get("solde"));
    if (!nom || (!joint || solde != null) && !finiteFinance(solde) || !validDateFinance(date)) throw Error("Compte invalide");
    if (financeJoint(account) && !joint) throw Error("Le compte est lié à son espace commun.");
    const accounts = financeAccounts();
    const usage = data.get("usage");
    if (!Object.hasOwn(financeAccountRoles, usage)) throw Error("Usage invalide.");
    const updated = {...account, id: account?.id || financeId(), nom, solde, date, usage,
      propriete: joint ? "joint" : "personnel"};
    const patch = {};
    if (joint) {
      const first = data.get("owner").trim(), second = data.get("partner").trim();
      const part = budgetCents(data.get("part"));
      if (!first || !second || data.get("part") === "" || part < 0 || part > 10000) throw Error("Renseignez les deux participants et leur répartition.");
      const ownerId = owner?.id || financeHouseholds()[0]?.proprietaireId || financeId();
      const group = financeRecordRevision(foyer, ownerId, {id: foyer?.id || financeId(), proprietaireId: ownerId, espacePersonnelId: "personnel:" + ownerId,
        participants: [{id: ownerId, nom: first, part}, {id: partner?.id || financeId(), nom: second, part: 10000 - part}]});
      validateFinanceHousehold(group);
      Object.assign(updated, financeRecordRevision(account, ownerId, {...updated, espaceId: group.id, banque: data.get("banque").trim(),
        seuil: Number(data.get("seuil") || 0), decouvert: Number(data.get("decouvert") || 0)}));
      patch.finance_foyers = JSON.stringify([...financeHouseholds().filter(item => item.id !== group.id), group]);
    }
    patch.finance_comptes = JSON.stringify(account ? accounts.map(item => item.id === account.id ? updated : item) : [...accounts, updated]);
    await financeStore.write(patch);
  });
  const form = document.getElementById("finance-planner-form");
  const syncOwnership = () => { form.querySelector("[data-joint-fields]").hidden = form.elements.propriete.value !== "joint"; };
  form.elements.propriete.onchange = syncOwnership;
  syncOwnership();
  if (account) addBalanceDeletionAction(form,"Supprimer le compte",() => confirmBalanceDeletion({
    key:"finance_comptes",id:account.id,name:account.nom,label:"Supprimer le compte",
    success:"Compte supprimé.",onCancel:() => editFinanceAccount(account)
  }));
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

function editFinanceSchedule(schedule, suggestion, defaultKind = "fixe", saved) {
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
  const frequency = !suggestion?.sourceId && (defaultKind === "credit" || Boolean(suggestion)) ? "mensuelle" : "ponctuelle";
  const goalOptions = (window.objectifsEpargne || []).map(goal =>
    `<option value="${escapeFinance(goal.id)}" ${String(goal.id) === schedule?.objectifId ? "selected" : ""}>${escapeFinance(goal.nom)}</option>`).join("");
  financePlannerForm(schedule ? "Modifier le paiement prévu" : defaultKind === "credit" ? "Ajouter un financement" : "Planifier un mouvement", `
    <label>Libellé <input class="modal-input" name="nom" maxlength="120" required value="${escapeFinance(selected?.nom)}"></label>
    <label>Compte <select class="modal-input" name="compteId" required>${accountOptionsFinance(selected?.compteId ?? balanceState.account, true)}</select></label>
    <label>Type <select class="modal-input" name="nature">${kindOptions}</select></label>
    <label><input name="exceptionnelle" type="checkbox" ${selected?.exceptionnelle || defaultKind === "exceptionnelle" || budgetKind(selected || {}) === "exceptionnelle" ? "checked" : ""}> Hors budget courant (exceptionnelle)</label>
    <label>Montant habituel (€) <input class="modal-input" name="montant" type="number" min="0.01" step="0.01" required value="${escapeFinance(selected?.montant)}"></label>
    <label>Début <input class="modal-input" name="date" type="date" required value="${escapeFinance(date)}"></label>
    <div data-credit-group>${creditGroupField(schedule)}</div>
    <label>Jour du prélèvement <input class="modal-input" name="jour" type="number" min="1" max="31" value="${schedule?.jour || ""}" placeholder="Jour de la date de début"></label>
    <label>Catégorie <select class="modal-input" name="categorie"><option value="">Sans catégorie</option>${categoryOptions}</select></label>
    <details><summary>Options supplémentaires</summary>
    <label>Icône <select class="modal-input" name="icone"><option value="">Icône de catégorie</option>${iconOptions}</select></label>
    <label>Dernier prélèvement habituel <input class="modal-input" name="fin" type="date" value="${escapeFinance(schedule?.fin)}"></label>
    <label>Date de régularisation annuelle <input class="modal-input" name="regularisationDate" type="date" value="${escapeFinance(schedule?.regularisation?.date)}"></label>
    <label>Montant de la régularisation (€) <input class="modal-input" name="regularisationMontant" type="number" step="0.01" min="0.01" placeholder="Montant à confirmer" value="${escapeFinance(schedule?.regularisation?.montant)}"></label>
    <label><input name="regularisationConfirmee" type="checkbox" ${schedule?.regularisation?.confirmee ? "checked" : ""}> Montant de la régularisation confirmé</label>
    <label><input name="commun" type="checkbox" ${selected?.commun ? "checked" : ""}> Dépense commune</label>
    <label>Ma part (%) <input class="modal-input" name="quotePart" type="number" min="0" max="100" step="0.01" required value="${schedule?.quotePart ?? suggestion?.quotePart ?? (suggestion?.commun ? 50 : 100)}"></label>
    <button class="balance-button" type="button" data-foyer-share>Reprendre la quote-part du foyer</button>
    <label data-schedule-goal>Objectif d’épargne <select class="modal-input" name="objectifId"><option value="">Aucun</option>${goalOptions}</select></label>
    ${financeScheduleFrequencyFields(schedule, frequency)}
    <label><input name="historique" type="checkbox" ${schedule?.estimation === "historique" ? "checked" : ""}> Estimer le montant d’après l’historique</label>
    <label><input name="confirmee" type="checkbox" ${schedule?.confirmee ? "checked" : ""}> Montant habituel confirmé</label></details>`,
  async data => {
    const updated = {
      ...schedule, ...(suggestion?.referenceBudgetId ? {referenceBudgetId:suggestion.referenceBudgetId} : {}),
      id: schedule?.id || financeId(), nom: data.get("nom").trim(), compteId: data.get("compteId"),
      montant: Number(data.get("montant")), date: data.get("date"), mensuelle: data.get("frequence") === "mensuelle",
      frequence: data.get("frequence"), ...(data.get("jour") ? {jour: Number(data.get("jour"))} : {jour: null}),
      moisActifs: data.getAll("moisActifs").map(Number), moisExclus: data.getAll("moisExclus").map(Number),
      categorie: data.get("categorie"), icone: data.get("icone"),
      nature: data.get("nature"), commun: data.has("commun"), exceptionnelle: data.has("exceptionnelle") || data.get("nature") === "exceptionnelle", fin: data.get("fin"), quotePart: Number(data.get("quotePart")),
      objectifId: data.get("objectifId"), estimation: data.has("historique") ? "historique" : "manuel",
      confirmee: data.has("confirmee")
    };
    updated.mensualisation = Boolean(data.get("regularisationDate"));
    updated.regularisation = updated.mensualisation ? {
      date: data.get("regularisationDate"),
      montant: data.get("regularisationMontant") === "" ? null : Number(data.get("regularisationMontant")),
      confirmee: data.has("regularisationConfirmee")
    } : null;
    if (!updated.nom || !finiteFinance(updated.montant) || updated.montant <= 0 || !validDateFinance(updated.date) ||
      !(updated.compteId === "externe" && updated.commun && !budgetIncome(updated.nature)) &&
      !financeAccounts().some(account => String(account.id) === updated.compteId)) throw Error("Échéance invalide");

    if (suggestion?.referenceBudgetId && (!window.depensesDetail.some(row => sameFinanceId(row.id,suggestion.referenceBudgetId) && financeBudgetReference(row)) ||
      financeSchedules().some(rule => sameFinanceId(rule.referenceBudgetId,suggestion.referenceBudgetId) &&
        (!rule.arret || rule.arret > getDateAujourdhui()) && (!rule.fin || (rule.regularisation?.date || rule.fin) >= getDateAujourdhui())))) {
      throw Error("Une programmation existe déjà pour cette référence, ou la référence a changé.");
    }
    validateBudgetSchedule(updated);
    const schedules = financeSchedules();
    const linked = schedule && [...window.depensesDetail, ...window.revenusDetail].filter(row => hasScheduleFinance(row, schedule));
    if (linked?.length && (String(schedule.compteId) !== updated.compteId ||
      budgetIncome(budgetKind(schedule)) !== budgetIncome(updated.nature) ||
      linked.some(row => {
        const original = JSON.parse(row.rapprochement)[1];
        return !budgetScheduleHasDate(updated, original);
      }))) throw Error("Cette modification supprimerait une échéance rapprochée.");
    const patch = {finance_echeances: JSON.stringify(schedule
      ? schedules.map(item => item.id === schedule.id ? updated : item) : [...schedules, updated])};
    if (suggestion?.sourceId) {
      const row = window.depensesDetail.find(item => sameFinanceId(item.id, suggestion.sourceId));
      if (!row || row.rapprochement || financeDate(row) <= getDateAujourdhui() || budgetIncome(updated.nature) ||
        !sameFinanceId(row.compteId, updated.compteId) || financeDate(row) !== updated.date ||
        budgetOccurrenceDate(updated, budgetMonth(updated.date)) !== updated.date) {
        throw Error("Conservez le compte et la date de la dépense pour l’associer à la règle.");
      }
      patch.depensesDetail = JSON.stringify(window.depensesDetail.map(item => item === row
        ? {...item, rapprochement: budgetOccurrenceKey(updated, updated.date)} : item));
    }
    if(updated.nature==="credit")Object.assign(patch,groupPatch(updated,data));
    await financeStore.write(patch,Boolean(patch.finance_groupes&&!financeStore.getItem("finance_groupes")));
    if (saved) saved(updated);
  });
  const form = document.getElementById("finance-planner-form");
  const sync = () => { form.querySelector("[data-custom-months]").hidden = form.elements.frequence.value !== "personnalisee"; };
  form.querySelector("[data-foyer-share]").onclick = () => financeUseHouseholdShare(form.elements.compteId.value, form.elements.quotePart, form.elements.commun);
  const syncGoal = () => { form.querySelector("[data-credit-group]").hidden=form.elements.nature.value!=="credit"; form.querySelector("[data-schedule-goal]").hidden = form.elements.nature.value !== "epargne"; };
  form.elements.nature.addEventListener("change",syncGoal);
  syncGoal();
  form.elements.frequence.addEventListener("change", sync);
  sync();
}

function hasScheduleFinance(row, schedule) {
  return typeof row.rapprochement === "string" && row.rapprochement.startsWith(
    "[" + JSON.stringify(String(schedule.id)) + ",");
}

async function linkFinanceTransaction(row, key) {
  try {
    const field = window.depensesDetail.includes(row) ? "depensesDetail" : "revenusDetail";
    if (!window[field].includes(row) || key && [...window.depensesDetail, ...window.revenusDetail].some(
      item => item !== row && item.rapprochement === key)) throw Error("Ce rapprochement a changé. Ouvrez à nouveau l’échéance.");
    const rule = key ? financeSchedules().find(schedule => hasScheduleFinance({rapprochement: key}, schedule)) : null;
    const updated = {...row, rapprochement: key};
    if (field === "depensesDetail" && (rule?.exceptionnelle || rule?.nature === "exceptionnelle")) updated.exceptionnelle = true;
    await financeStore.write({[field]: JSON.stringify(window[field].map(item => item === row ? updated : item))});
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
  openModal("Associer au paiement enregistré l’échéance", '<ul id="finance-matches" class="finance-list"></ul>');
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

function financePurchasePreview(purchase, accounts, today, cash, project) {
  const payer = accounts.find(row => sameFinanceId(row.id, purchase.compteId) && financePersonal(row) && balanceCurrentAccount(row));
  const saver = accounts.find(row => sameFinanceId(row.id, purchase.savingsId) && financePersonal(row) && !balanceCurrentAccount(row));
  const {cents, savings, liquid, date, debit, credit} = purchase;
  const bankPayment = cents - liquid;
  if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(liquid) || !Number.isSafeInteger(savings) || cents <= 0 ||
    liquid < 0 || savings < 0 || savings + liquid > cents || !validDateFinance(date) || date < today ||
    (bankPayment && (!payer || payer.date > today || date <= payer.date)) ||
    (savings && (!saver || saver.date > today || !validDateFinance(debit) || !validDateFinance(credit) ||
      debit < today || debit <= saver.date || credit < debit || credit > date))) {
    throw Error("Vérifiez les sources, les comptes et les dates. Le crédit d’épargne doit précéder ou coïncider avec l’achat.");
  }
  const transfer = savings ? {source: String(saver.id), destination: String(payer.id), montant: savings / 100,
    debit, credit, nom: purchase.nom, debite: false, credite: false} : null;
  const legs = transfer && !purchase.existingTransfer ? financeTransferLegs([transfer]) : [];
  const payment = bankPayment ? {compteId: String(payer.id), date, montant: bankPayment / 100, nom: purchase.nom,
    categorie: purchase.category, nature: purchase.exceptional ? "exceptionnelle" : "courante", exceptionnelle: purchase.exceptional,
    frequence: "ponctuelle", mensuelle: false} : null;
  const extras = [...legs, ...(payment && !purchase.existingPayment ? [{account: payment.compteId, date, cents: -bankPayment, settled: false}] : [])];
  const eligible = accounts.filter(account => financePersonal(account) && account.date <= today);
  const before = balanceWealth(eligible.map(account => ({usage: account.usage,
    cents: project(account, date, []).forecast})), cash);
  const after = balanceWealth(eligible.map(account => ({usage: account.usage,
    cents: project(account, date, extras).forecast})), cash - liquid);
  const horizon = budgetDateOffset(date, 30);
  const risks = eligible.flatMap(account => {
    const result = project(account, horizon, extras);
    return result.overdraft ? [{account: account.nom, date: result.overdraft}] : [];
  });
  const insufficient = [liquid > cash ? "Espèces insuffisantes." : "",
    savings && project(saver, debit, legs).forecast < 0 ? "Épargne bancaire insuffisante à la date du retrait." : "",
    bankPayment && project(payer, date, extras).forecast < 0 ? "Compte de paiement insuffisamment approvisionné à la date de l’achat." : ""].filter(Boolean);
  return {before, after, risks, insufficient, transfer, payment, saver, budgetImpact: purchase.exceptional ? 0 : cents};
}

function financePurchaseResult(purchase) {
  const today = getDateAujourdhui();
  const project = (account, date, extra) => financeProjection(account, date,
    financeSchedules(), window.revenusDetail, window.depensesDetail, today, null, extra);
  return financePurchasePreview(purchase, financeAccounts(), today, budgetCents(window.especes), project);
}

function showFinancePurchaseResult(purchase, result) {
  const metrics = [["Comptes courants", "current"], ["Épargne bancaire", "savings"], ["Espèces", "cash"], ["Patrimoine financier", "wealth"]];
  const savingsTarget = budgetCents(financeStore.getItem("objectifEpargne") || 0);
  const savingsProgress = column => savingsTarget > 0
    ? balanceObjectiveProgress((column.savings + column.cash) / 100, savingsTarget / 100).percent + " %" : "Objectif non défini";
  const lep = result.saver?.lep && result.transfer ? (() => {
    const current = financeProjection(result.saver, getDateAujourdhui(), financeSchedules(), window.revenusDetail, window.depensesDetail)?.real;
    const before = lepSavingsOverview(result.saver, current);
    const after = lepSavingsOverview(result.saver, current, getDateAujourdhui(), purchase.existingTransfer ? [] :
      [{date: result.transfer.debit, cents: -purchase.savings, actual: false}]);
    return [before.annual, after.annual, before.future, after.future];
  })() : null;
  const amount = value => value == null ? "Indisponible" : balanceMoney(value);
  openModal(purchase.nom, `<div id="finance-purchase-result">
    <p>Simulation au ${balanceDateLabel(purchase.date)}</p>
    <div class="finance-table"><table><thead><tr><th>Périmètre</th><th>Avant</th><th>Après</th></tr></thead><tbody>
    ${metrics.map(([label, key]) => `<tr><th scope="row">${label}</th><td>${amount(result.before[key])}</td><td>${amount(result.after[key])}</td></tr>`).join("")}
    <tr><th scope="row">Objectif global d’épargne</th><td>${balanceState.masked ? "••••" : savingsProgress(result.before)}</td><td>${balanceState.masked ? "••••" : savingsProgress(result.after)}</td></tr>
    ${lep ? `<tr><th scope="row">Intérêts LEP estimés au 31 décembre</th><td>${amount(lep[0])}</td><td>${amount(lep[1])}</td></tr>
    <tr><th scope="row">Intérêts LEP estimés sur douze mois</th><td>${amount(lep[2])}</td><td>${amount(lep[3])}</td></tr>` : ""}</tbody></table></div>
    <p>Impact sur le budget courant · ${amount(result.budgetImpact)}</p>
    ${result.insufficient.map(message => `<p class="balance-warning">${message}</p>`).join("")}
    ${result.risks.map(risk => `<p class="balance-warning">${escapeFinance(risk.account)} · découvert possible le ${balanceDateLabel(risk.date)}</p>`).join("")}
    ${purchase.liquid ? "<p>La part en espèces reste simulée. Enregistrez-la dans Épargne après le paiement.</p>" : ""}
    <div class="balance-inline-actions"><button type="button" class="balance-button" id="finance-purchase-edit">Modifier la simulation</button>
    <button type="button" class="balance-button" id="finance-scenario-clear">Effacer la simulation</button>
    ${result.payment && !purchase.liquid ? '<button type="button" class="balance-button" id="finance-purchase-prepare">Préparer les opérations</button>' : ""}</div></div>`);
  document.getElementById("finance-purchase-edit").onclick = editFinanceScenario;
  document.getElementById("finance-scenario-clear").onclick = () => { clearFinanceScenario(); closeModal(); };
  const prepare = document.getElementById("finance-purchase-prepare");
  if (prepare) prepare.onclick = () => confirmFinancePurchase(purchase);
}

function confirmFinancePurchase(purchase) {
  const result = financePurchaseResult(purchase);
  const {payment, transfer} = result;
  if (!payment || purchase.liquid) return;
  const matchesTransfer = row => transfer && !row.achatId && row.source === transfer.source && row.destination === transfer.destination &&
    row.debit === transfer.debit && row.credit === transfer.credit && budgetCents(row.montant) === purchase.savings;
  const transferCandidates = financeTransfers().filter(matchesTransfer);
  const candidates = financeExternal(window.depensesDetail).filter(row => !row.rapprochement &&
    sameFinanceId(row.compteId, payment.compteId) && financeDate(row) === payment.date &&
    budgetCents(row.montant) === budgetCents(payment.montant) && row.id != null);
  financePlannerForm("Confirmer la programmation", `
    <p>${transfer ? `Virement interne · débit le ${balanceDateLabel(transfer.debit)}, crédit le ${balanceDateLabel(transfer.credit)} · ${balanceMoney(purchase.savings)}.` : ""}</p>
    <p>Achat le ${balanceDateLabel(payment.date)} · ${balanceMoney(budgetCents(payment.montant))}. Enregistrement dans Balance uniquement.</p>
    ${candidates.length ? `<label>Dépense déjà enregistrée <select name="existing" class="modal-input" required><option value="">Choisir une opération</option>
      <option value="nouvelle">Il s’agit d’un autre achat</option>${candidates.map(row => `<option value="${escapeFinance(row.id)}">${escapeFinance(row.nom)}</option>`).join("")}</select></label>` : ""}
    ${transferCandidates.length ? `<label>Virement déjà présent <select name="existingTransfer" class="modal-input" required>
      <option value="">Choisir le virement</option>${transferCandidates.map(row =>
        `<option value="${escapeFinance(row.id)}">${escapeFinance(row.nom)} · ${balanceMoney(budgetCents(row.montant))}</option>`).join("")}</select></label>` : ""}
    <label><input type="checkbox" required> Confirmer l’enregistrement des opérations dans Balance</label>`,
  async data => {
    const schedules = financeSchedules();
    const transfers = financeTransfers();
    const selected = data.get("existing");
    const existing = selected && selected !== "nouvelle" ? financeExternal(window.depensesDetail).find(
      row => sameFinanceId(row.id, selected) && candidates.includes(row) && !row.rapprochement) : null;
    if (selected && selected !== "nouvelle" && !existing) throw Error("L’opération à rapprocher a changé.");
    const existingTransferId = data.get("existingTransfer");
    const existingTransfer = existingTransferId && transfers.find(row => row.id === existingTransferId && matchesTransfer(row));
    if (existingTransferId && !existingTransfer) throw Error("Le virement à rapprocher a changé.");
    const current = financePurchaseResult({...purchase, existingPayment: Boolean(existing), existingTransfer: Boolean(existingTransfer)});
    if (!current.payment || current.insufficient.length) throw Error("Fonds insuffisants à la date d’opération. Vérifiez la simulation.");
    const samePayment = row => row.date === payment.date && sameFinanceId(row.compteId, payment.compteId) &&
      budgetCents(row.montant) === budgetCents(payment.montant) && financeLabel(row.nom) === financeLabel(payment.nom);
    if (schedules.some(samePayment)) throw Error("Une échéance identique existe déjà. Retrouvez-la dans le calendrier.");
    const rule = {...payment, id: financeId()};
    const patch = {finance_echeances: JSON.stringify([...schedules, rule])};
    if (transfer) {
      if (!existingTransfer && transfers.some(row => row.source === transfer.source && row.destination === transfer.destination &&
        row.debit === transfer.debit && row.credit === transfer.credit && budgetCents(row.montant) === purchase.savings)) {
        throw Error("Un virement identique existe déjà. Sélectionnez-le s’il est disponible ou consultez ses liens dans Comptes.");
      }
      const row = {...(existingTransfer || transfer), id: existingTransfer?.id || financeId(), achatId: rule.id};
      validateFinanceTransfer(row);
      patch.finance_virements = JSON.stringify(existingTransfer
        ? transfers.map(candidate => candidate === existingTransfer ? row : candidate) : [...transfers, row]);
    }
    if (existing) patch.depensesDetail = JSON.stringify(window.depensesDetail.map(row => row === existing
      ? {...row, exceptionnelle: payment.exceptionnelle, rapprochement: budgetOccurrenceKey(rule, rule.date)} : row));
    await financeStore.write(patch);
    financeScenario = null;
  });
}

function editFinanceScenario() {
  const old = financeScenario || {};
  const today = getDateAujourdhui();
  const options = (use, id) => '<option value="">Choisir</option>' + financeAccounts().filter(row => financePersonal(row) && balanceCurrentAccount(row) === use)
    .map(row => `<option value="${escapeFinance(row.id)}" ${sameFinanceId(id, row.id) ? "selected" : ""}>${escapeFinance(row.nom)}</option>`).join("");
  const input = (name, value) => `<input class="modal-input" name="${name}" type="number" step="0.01" min="0" value="${value ?? ""}">`;
  financePlannerForm("Simuler une dépense", `
    <label>Intitulé <input class="modal-input" name="nom" maxlength="120" value="${escapeFinance(old.nom || "Achat simulé")}"></label>
    <label>Montant (€) ${input("montant", old.cents / 100 || "")}</label>
    <label>Date d’achat <input class="modal-input" name="date" type="date" required value="${old.date || today}"></label>
    <label>Catégorie <select class="modal-input" name="category"><option value="">Sans catégorie</option>${getCategoriesFinance().map(category => `<option value="${escapeFinance(category)}" ${category === old.category ? "selected" : ""}>${escapeFinance(balancePlainLabel(category))}</option>`).join("")}</select></label>
    <label>Budget <select class="modal-input" name="exceptional"><option value="oui">Exceptionnelle</option><option value="non" ${old.exceptional === false ? "selected" : ""}>Courante</option></select></label>
    <label>Source de financement <select class="modal-input" name="funding">${Object.entries({courant: "Comptes courants", epargne: "Épargne bancaire", especes: "Espèces", mixte: "Financement mixte"}).map(([id, label]) => `<option value="${id}" ${id === old.funding ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label data-paying>Compte de paiement <select class="modal-input" name="compteId">${options(true, old.compteId)}</select></label>
    <div data-mixed>
      <label>Épargne bancaire (€) ${input("savings", old.savings / 100 || 0)}</label>
      <label>Espèces (€) ${input("liquid", old.liquid / 100 || 0)}</label>
      <p>Le reste est financé par le compte courant.</p></div>
    <div data-savings>
      <label>Compte d’épargne <select class="modal-input" name="savingsId">${options(false, old.savingsId)}</select></label>
      <label>Débit de l’épargne <input class="modal-input" name="debit" type="date" value="${old.debit || ""}"></label>
      <label>Crédit du compte courant <input class="modal-input" name="credit" type="date" value="${old.credit || ""}"></label>
    </div>`, async data => {
    const cents = budgetCents(data.get("montant")), funding = data.get("funding");
    const date = data.get("date");
    const purchase = {cents, date, funding, nom: data.get("nom").trim() || "Achat simulé", category: data.get("category"),
      exceptional: data.get("exceptional") === "oui", compteId: data.get("compteId"), savingsId: data.get("savingsId"),
      savings: funding === "epargne" ? cents : funding === "mixte" ? budgetCents(data.get("savings")) : 0,
      liquid: funding === "especes" ? cents : funding === "mixte" ? budgetCents(data.get("liquid")) : 0,
      debit: data.get("debit") || date, credit: data.get("credit") || date};
    const result = financePurchaseResult(purchase);
    financeScenario = purchase;
    setTimeout(() => showFinancePurchaseResult(purchase, result), 0);
  });
  const form = document.getElementById("finance-planner-form");
  form.querySelector('button:not([type="button"])').textContent = "Calculer";
  const sync = () => {
    const funding = form.elements.funding.value;
    form.querySelector("[data-mixed]").hidden = funding !== "mixte";
    form.querySelector("[data-savings]").hidden = funding !== "mixte" && funding !== "epargne";
    form.querySelector("[data-paying]").hidden = funding === "especes";
  };
  form.elements.funding.onchange = sync;
  sync();
}

function clearFinanceScenario() {
  financeScenario = null;
  refreshApp();
}

async function saveFinanceOccurrence(event, override, following = false) {
  const schedules = financeSchedules();
  const schedule = schedules.find(row => row.id === event.schedule.id);
  if (!schedule) throw Error("Cette règle a été retirée");
  if (budgetCreditConfirmed({...event,schedule},getDateAujourdhui())) throw Error("Cette mensualité est déjà déclarée payée.");
  const allActual = [...window.depensesDetail, ...window.revenusDetail];
  if (allActual.some(row => row.rapprochement === event.key)) throw Error("Cette échéance est déjà rapprochée.");
  if (override?.exclue && event.date <= getDateAujourdhui() && allActual.some(row =>
    String(row.compteId) === String(event.compteId) && financeDate(row) === event.date &&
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
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0.01" ${event.regularisation ? "" : "required"} value="${event.cents == null ? "" : event.cents / 100}"></label>
    <label><input name="confirmee" type="checkbox" ${event.status === "confirmé" ? "checked" : ""}> Montant confirmé</label>
    ${!event.regularisation && budgetFrequency(event.schedule) !== "ponctuelle" ? '<label>Modifier <select name="portee" class="modal-input"><option value="one">Uniquement cette échéance</option><option value="future">Son montant et celui des suivantes</option></select></label>' : ""}
    ${saved ? '<label><input name="reset" type="checkbox"> Rétablir la règle</label>' : ""}`,
  async data => saveFinanceOccurrence(event, data.has("reset") ? null : {
    date: data.get("date"), montant: data.get("montant") === "" ? null : Number(data.get("montant")), confirmee: data.has("confirmee")
  }, !data.has("reset") && data.get("portee") === "future"));
}

async function toggleFinanceOccurrence(event) {
  try {
    const current = event.schedule.exceptions?.[event.original];
    await saveFinanceOccurrence(event, event.excluded ? null : {...current, date: event.date,
      montant: event.cents == null ? null : event.cents / 100, confirmee: event.status === "confirmé", exclue: true, exclusionConservee: Boolean(current)});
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

function financeOccurrenceActions(event, linked) {
  const {schedule, date, original, cents, nature} = event;
  const actions = linked ? [["Dissocier le paiement", () => linkFinanceTransaction(linked, "")]]
      : event.excluded ? [["Rétablir", () => toggleFinanceOccurrence(event)]] : [["Associer au paiement enregistré", () => showFinanceReconciliation({...schedule, compteId: event.compteId}, date, original, cents)],
        ["Cette échéance", () => editFinanceOccurrence(event)]];
    if (cents == null && !linked && !event.excluded) actions.shift();
    if (!linked && !event.excluded && budgetFrequency(schedule) !== "ponctuelle") actions.push(["Ignorer ce mois-ci", () => toggleFinanceOccurrence(event)]);
    if (!linked && !event.excluded && nature === "variable") actions.push(["Importer EDF Tempo", () => importFinanceTempo(event)]);
    if (budgetKind(schedule) === "credit") actions.push(["Voir le financement",() => showFinanceCreditDetails(schedule)]);
    actions.push(["Modifier la dépense", () => {
      const row = window.depensesDetail.find(item => sameFinanceId(item.id,schedule.referenceBudgetId));
      if (row) modifierDepense(window.depensesDetail.indexOf(row),updated => showBalanceExpense(updated));
      else if (budgetKind(schedule) === "credit" && schedule.financement) editFinanceCredit(schedule);
      else editFinanceSchedule(schedule);
    }]);
    actions.push(["Retirer la programmation", () => confirmBalanceDeletion({key:"finance_echeances",id:schedule.id,name:schedule.nom,
      label:budgetKind(schedule) === "credit" ? "Supprimer le financement" : "Retirer la programmation",
      description:"Les opérations enregistrées sont conservées. Les échéances associées sont retirées.",
      success:"Programmation retirée."})]);
  const funding = financeTransfers().find(item => item.achatId === schedule.id);
  if (funding) actions.push(["Virement de financement", () => editFinanceTransfer(funding)]);
  return actions;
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
  const jointBalances = document.getElementById("finance-joint-balances");
  const repeats = document.getElementById("finance-recurring");
  const scenarioLabel = document.getElementById("finance-scenario-status");
  balances.replaceChildren();
  jointBalances.replaceChildren();
  repeats.replaceChildren();
  scenarioLabel.textContent = financeScenario ? "Simulation active pour " + balanceFormatDate(financeScenario.date) + " · " +
    balanceMoney(financeScenario.cents) : "";
  if (!accounts.some(financeJoint)) plannerRowFinance(jointBalances, "Aucun compte joint", "", [["Configurer", () => editFinanceAccount(null, true)]]);
  if (!accounts.some(financePersonal)) plannerRowFinance(balances, "Ajoutez un compte", "Indiquez un solde de référence pour calculer la prévision.", []);
  const projections = new Map();
  const accountMonthEnd = monthControlsFinance(today.slice(0,7)).end;
  for (const account of accounts) {
    const project = through => financeProjection(account, through, schedules, credits, expenses, today);
    const monthly = project(end);
    const annual = project(month.slice(0, 4) + "-12-31");
    const cycle = budgetSalaryCycle(schedules, account.id, anchor, credits, financeDate);
    const cycleResult = cycle && project(cycle.end);
    const money = cents => euro(cents / 100);
    const forecast=project([accountMonthEnd,end,month.slice(0,4)+"-12-31",cycle?.end||"",budgetDateOffset(today,balanceState.horizon)].sort().at(-1));
    const negative=forecast && account.date<=today && firstNegative(forecast,today);
    const risk=forecast?.overdraft, nearRisk=negative?.date;
    if (balanceCurrentAccount(account) || financeJoint(account)) projections.set(String(account.id),
      {monthly:project(accountMonthEnd),end:accountMonthEnd,forecast,negative,risk:nearRisk});
    const current = project(today);
    const card = document.createElement("li");
    card.className = "balance-bank-card";
    card.dataset.account=account.id;
    const display = end === accountMonthEnd ? monthly : project(accountMonthEnd);
    const joint = financeJoint(account);
    const rate = account.lep && lepLatestRate(account.lep,today);
    const shown = cents => cents == null ? "—" : money(cents);
    card.innerHTML = `<button type="button" class="balance-bank-open">
      <span class="balance-bank-name">${balanceIcon(joint ? "people" : account.usage === "epargne" ? "save" : "bank")}${escapeFinance(account.nom)}</span>
      <span>${account.usage === "epargne" && !joint ? "Montant disponible" : "Solde actuel"} <strong>${shown(current?.real)}</strong></span>
      ${account.lep && !joint ? `<span>Taux annuel <strong>${rate ? (rate.bps/100).toLocaleString("fr-FR") + " %" : "Non renseigné"}</strong></span>` :
        `<span>Solde prévu au ${balanceDateLabel(accountMonthEnd)} <strong>${shown(display?.forecast)}</strong></span>`}
      ${display?.incomplete ? "<span>Prévision partielle</span>" : ""}
      </button>`;
    card.querySelector("button").onclick = () => {
      if (financeJoint(account)) { showFinanceJoint(account); return; }
      openModal(account.nom, '<ul class="finance-list" id="balance-account-detail"></ul>');
      const list = document.getElementById("balance-account-detail");
      for (const [label, value] of [
        ["Dernier solde renseigné · " + balanceFormatDate(account.date), euro(account.solde)],
        ["Comment le solde actuel est calculé", "Balance ajoute les mouvements enregistrés depuis cette date."], ["Budget libre", monthly ? money(monthly.free) : "—"],
        ["Prévision de fin d’année", annual ? money(annual.forecast) : "—"],
        ["Minimum prévisionnel", monthly ? money(monthly.minimum) : "—"],
        ["Budget libre du cycle salarial", cycleResult ? money(cycleResult.free) : "—"]
      ]) plannerRowFinance(list, label, value, []);
      plannerRowFinance(list, "Actions", "", [["Mouvements", () => showFinanceAccountMovements(account)],
        ["Contrôler le solde", () => showFinanceStatement(account)], ["Modifier", () => editFinanceAccount(account)]]);
    };
    if (risk && negative) {
      const alert = document.createElement("button");
      alert.type = "button";
      alert.className = "balance-button balance-risk-pill";
      alert.textContent = "Risque · " + balanceFormatDate(risk);
      alert.onclick = () => openInsight({kind:"overdraft",title:"Risque de découvert",level:"Risque financier",
        name:account.nom,account,date:negative.date,cents:negative.cents,forecast});
      card.append(alert);
    }
    const actions = document.createElement("div");
    actions.className = "balance-bank-actions";
    for (const [label, icon, action] of [
      ["Mouvements", "history", () => showFinanceAccountMovements(account)],
      ...(account.lep && !joint ? [["Épargne", "save", () => showSection("epargne")]] : []),
      ["Détails du compte", "tools", () => card.querySelector(".balance-bank-open").click()]
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "balance-button balance-icon-button";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.innerHTML = balanceIcon(icon);
      button.onclick = action;
      actions.append(button);
    }
    card.append(actions);
    (financeJoint(account) ? jointBalances : balances).append(card);
  }
  const history = budgetActualRows(credits, expenses, financeDate).filter(row => row.date <= today);
  const events = budgetOccurrences(schedules, month + "-01", end, history, financeLabel);
  const posted = new Map([...credits, ...expenses].filter(row => row.rapprochement).map(row => [row.rapprochement, row]));
  const financings = renderFinanceCredits(schedules, accounts, expenses, today);
  const completed = new Map([...posted].filter(([, row]) => financeDate(row) && financeDate(row) <= today));
  const insights = budgetInsights({accounts: accounts.filter(account => balanceCurrentAccount(account) || financeJoint(account)),
    projections, financings, events, posted: completed}).filter(insight => insight.kind !== "budget" || !accounts.some(account => financeJoint(account) && account.id === insight.account.id));
  renderFinanceIntelligence([...insights, ...financeJointAlerts(accounts, today, monthControlsFinance(today.slice(0, 7)).end)
    .map(alert => ({...alert, kind: "foyer"}))],{today,accounts,projections,financings,expenses,schedules});
  renderBalanceMonthly();
}

function transactionFieldsFinance(row, credit) {
  const date = row ? financeDate(row) : (credit ? "" : getDateAujourdhui());
  const selected = row?.compteId ?? balanceState.account;
  const unavailable = row?.compteId && (credit || row.compteId !== "externe") &&
    !financeAccounts().some(account => sameFinanceId(account.id,row.compteId));
  return `<label>Compte <select id="finance-transaction-account" class="modal-input">${accountOptionsFinance(selected, !credit)}
    ${unavailable ? `<option value="${escapeFinance(row.compteId)}" selected>Compte d’origine (indisponible)</option>` : ""}</select></label>
    <label>Date de l’opération <input id="finance-transaction-date" class="modal-input" type="date" value="${escapeFinance(date)}"></label>`;
}

function readTransactionFieldsFinance(row, credit) {
  const compteId = document.getElementById("finance-transaction-account").value;
  const date = document.getElementById("finance-transaction-date").value;
  if ((date && !validDateFinance(date)) || (compteId && !date && (!row || !financeBudgetReference(row) && (compteId !== String(row.compteId || "") || financeDate(row)))) || (!credit && !row && !date)) {
    showToast("Renseignez une date d’opération valide.");
    return null;
  }
  // Conserver l’horodatage historique des imports Apple lors d’une modification.
  return {compteId, date: row?.date && date === financeDate(row) ? row.date : date};
}
