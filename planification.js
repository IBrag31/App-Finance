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

function occurrenceFinance(schedule, month) {
  if (!schedule.mensuelle) return schedule.date.startsWith(month) ? schedule.date : null;
  if (month < schedule.date.slice(0, 7)) return null;
  const {lastDay} = monthControlsFinance(month);
  return month + "-" + String(Math.min(lastDay, Number(schedule.date.slice(8)))).padStart(2, "0");
}

function occurrenceKeyFinance(schedule, date) {
  return JSON.stringify([String(schedule.id), date]);
}

function reconcileCandidatesFinance(schedule, date, expenses) {
  return expenses.filter(row => {
    const posted = financeDate(row);
    return !row.rapprochement && posted && String(row.compteId) === String(schedule.compteId)
      && financeCents(row.montant) === financeCents(schedule.montant)
      && Math.abs(Date.parse(posted) - Date.parse(date)) <= 5 * 86400000;
  }).sort((a, b) => Number(financeLabel(b.nom) === financeLabel(schedule.nom)) -
    Number(financeLabel(a.nom) === financeLabel(schedule.nom)));
}

function forecastFinance(account, end, schedules, credits, expenses) {
  const missingDate = account.date > end;
  if (missingDate) return null;
  const assigned = row => String(row.compteId) === String(account.id);
  const actual = row => assigned(row) && financeDate(row) > account.date && financeDate(row) <= end;
  let cents = financeCents(account.solde);
  for (const row of credits.filter(actual)) cents += financeCents(row.montant);
  for (const row of expenses.filter(actual)) cents -= financeCents(row.montant);
  const reconciled = new Set(expenses.filter(row => assigned(row) && financeDate(row) && financeDate(row) <= end)
    .map(row => row.rapprochement));
  for (const schedule of schedules.filter(assigned)) {
    if (!schedule.mensuelle) {
      if (schedule.date > account.date && schedule.date <= end &&
        !reconciled.has(occurrenceKeyFinance(schedule, schedule.date))) cents -= financeCents(schedule.montant);
      continue;
    }
    const start = [account.date.slice(0, 7), schedule.date.slice(0, 7)].sort()[1];
    const cursor = new Date(start + "-01T00:00:00Z");
    while (cursor.toISOString().slice(0, 7) <= end.slice(0, 7)) {
      const date = occurrenceFinance(schedule, cursor.toISOString().slice(0, 7));
      if (date > account.date && date <= end && !reconciled.has(occurrenceKeyFinance(schedule, date))) {
        cents -= financeCents(schedule.montant);
      }
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }
  return cents / 100;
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
    const button = form.querySelector("button");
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
  financePlannerForm(account ? "Modifier le compte" : "Ajouter un compte", `
    <label>Nom <input class="modal-input" name="nom" maxlength="80" required value="${escapeFinance(account?.nom)}"></label>
    <label>Solde de fin de journée (€) <input class="modal-input" name="solde" type="number" step="0.01" required value="${escapeFinance(account?.solde)}"></label>
    <label>Date du solde <input class="modal-input" name="date" type="date" required value="${account?.date || getDateAujourdhui()}"></label>`,
  async data => {
    const nom = data.get("nom").trim(), solde = Number(data.get("solde")), date = data.get("date");
    if (!nom || !finiteFinance(solde) || !validDateFinance(date)) throw Error("Compte invalide");
    const accounts = financeAccounts();
    const updated = {id: account?.id || financeId(), nom, solde, date};
    await financeStore.write({finance_comptes: JSON.stringify(account
      ? accounts.map(item => item.id === account.id ? updated : item) : [...accounts, updated])});
  });
}

function editFinanceSchedule(schedule, suggestion) {
  if (!financeAccounts().length) {
    editFinanceAccount();
    return;
  }
  const selected = schedule || suggestion;
  const date = schedule?.date || (suggestion ? getMoisBudget() + "-" + String(Math.min(
    Number(suggestion.posted.slice(8)), monthControlsFinance(getMoisBudget()).lastDay)).padStart(2, "0") : getDateAujourdhui());
  financePlannerForm(schedule ? "Modifier le prélèvement" : "Ajouter un prélèvement", `
    <label>Libellé <input class="modal-input" name="nom" maxlength="120" required value="${escapeFinance(selected?.nom)}"></label>
    <label>Compte <select class="modal-input" name="compteId" required>${accountOptionsFinance(selected?.compteId)}</select></label>
    <label>Montant (€) <input class="modal-input" name="montant" type="number" min="0.01" step="0.01" required value="${escapeFinance(selected?.montant)}"></label>
    <label>Première échéance <input class="modal-input" name="date" type="date" required value="${escapeFinance(date)}"></label>
    <label><input name="mensuelle" type="checkbox" ${schedule?.mensuelle || suggestion ? "checked" : ""}> Tous les mois</label>`,
  async data => {
    const updated = {
      id: schedule?.id || financeId(), nom: data.get("nom").trim(), compteId: data.get("compteId"),
      montant: Number(data.get("montant")), date: data.get("date"), mensuelle: data.has("mensuelle")
    };
    if (!updated.nom || !finiteFinance(updated.montant) || updated.montant <= 0 || !validDateFinance(updated.date) ||
      !financeAccounts().some(account => String(account.id) === updated.compteId)) throw Error("Échéance invalide");
    const schedules = financeSchedules();
    const linked = schedule && window.depensesDetail.some(row => hasScheduleFinance(row, schedule));
    if (linked && (schedule.date !== updated.date || schedule.mensuelle !== updated.mensuelle ||
      String(schedule.compteId) !== updated.compteId)) throw Error("Annulez les rapprochements avant de changer la date, la fréquence ou le compte.");
    await financeStore.write({finance_echeances: JSON.stringify(schedule
      ? schedules.map(item => item.id === schedule.id ? updated : item) : [...schedules, updated])});
  });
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

function showFinanceReconciliation(schedule, date) {
  const key = occurrenceKeyFinance(schedule, date);
  const candidates = reconcileCandidatesFinance(schedule, date, window.depensesDetail);
  openModal("Rapprocher le prélèvement", '<ul id="finance-matches" class="finance-list"></ul>');
  const list = document.getElementById("finance-matches");
  if (!candidates.length) plannerRowFinance(list, "Aucune opération compatible", "Même compte, même montant et date à ±5 jours.", []);
  for (const row of candidates) {
    plannerRowFinance(list, row.nom, financeDate(row) + " · " + euro(Number(row.montant)),
      [["Associer", () => {
        if (row.rapprochement || window.depensesDetail.some(item => item.rapprochement === key)) return;
        linkFinanceTransaction(row, key);
      }]]);
  }
}

function renderFinancePlanner() {
  const month = getMoisBudget();
  const {end} = monthControlsFinance(month);
  const accounts = financeAccounts(), schedules = financeSchedules();
  const balances = document.getElementById("finance-balances");
  const calendar = document.getElementById("finance-calendar");
  const repeats = document.getElementById("finance-recurring");
  balances.replaceChildren();
  calendar.replaceChildren();
  repeats.replaceChildren();
  if (!accounts.length) plannerRowFinance(balances, "Ajoutez un compte", "Indiquez un solde de référence pour calculer la prévision.", []);
  for (const account of accounts) {
    const balance = forecastFinance(account, end, schedules, window.revenusDetail, window.depensesDetail);
    plannerRowFinance(balances, account.nom, balance === null ? "Solde de référence postérieur au mois" : euro(balance),
      [["Modifier", () => editFinanceAccount(account)]]);
  }
  const events = schedules.map(schedule => ({schedule, date: occurrenceFinance(schedule, month)}))
    .filter(event => event.date).sort((a, b) => a.date.localeCompare(b.date));
  if (!events.length) plannerRowFinance(calendar, "Aucun prélèvement prévu", "", []);
  for (const {schedule, date} of events) {
    const key = occurrenceKeyFinance(schedule, date);
    const linked = window.depensesDetail.find(row => row.rapprochement === key);
    const account = accounts.find(row => String(row.id) === String(schedule.compteId));
    const actions = linked ? [["Annuler le lien", () => linkFinanceTransaction(linked, "")]]
      : [["Rapprocher", () => showFinanceReconciliation(schedule, date)]];
    actions.push(["Modifier", () => editFinanceSchedule(schedule)]);
    actions.push(["Retirer", async () => {
      if (window.depensesDetail.some(row => hasScheduleFinance(row, schedule))) {
        showToast("Annulez les rapprochements avant de retirer ce prélèvement.");
        return;
      }
      if (!confirm("Retirer ce prélèvement du calendrier ?")) return;
      try {
        await financeStore.write({finance_echeances: JSON.stringify(financeSchedules().filter(item => item.id !== schedule.id))});
        refreshApp();
      } catch (error) {
        showToast(error.message);
      }
    }]);
    plannerRowFinance(calendar, date.slice(8) + " · " + schedule.nom,
      [account?.nom, euro(Number(schedule.montant)), linked ? "Rapproché" : "Prévu"].filter(Boolean).join(" · "), actions);
  }
  const recurring = recurringFinance(window.depensesDetail);
  if (!recurring.length) plannerRowFinance(repeats, "Aucun motif sur trois mois consécutifs", "", []);
  for (const row of recurring) {
    plannerRowFinance(repeats, row.nom, euro(Number(row.montant)) + " par mois",
      [["Planifier", () => editFinanceSchedule(null, row)]]);
  }
}

function transactionFieldsFinance(row, credit) {
  const date = row ? financeDate(row) : (credit ? "" : getDateAujourdhui());
  return `<label>Compte <select id="finance-transaction-account" class="modal-input">${accountOptionsFinance(row?.compteId)}</select></label>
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
