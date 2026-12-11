"use strict";

const continuityIcons = {
  wallet: ['Portefeuille', '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6"/>'],
  home: ['Logement', '<path d="m3 10 9-7 9 7v10H3z M9 20v-6h6v6"/>'],
  bolt: ['Énergie', '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>'],
  bag: ['Achats', '<path d="M4 8h16l1 13H3zM8 9V7a4 4 0 0 1 8 0v2"/>'],
  car: ['Transport', '<path d="m3 14 2-6h14l2 6v5H3zM3 14h18M6 17h1m10 0h1"/>'],
  heart: ['Santé', '<path d="M12 20 4 12C-1 6 8 2 12 8c4-6 13-2 8 4z"/>'],
  device: ['Appareil', '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 19h4"/>'],
  tools: ['Atelier', '<path d="m15 4 5 5-11 11H4v-5zM13 6l5 5"/>'],
  save: ['Épargne', '<path d="m12 3 8 6-8 12L4 9zM4 9h16"/>'],
  chart: ['Analyses', '<path d="M4 3v17h17M8 15l4-5 4 3 5-6"/>'],
  folder: ['Catégorie', '<path d="M3 6h7l2 3h9v11H3z"/>'],
  history: ['Historique', '<path d="M3 12a9 9 0 1 1 3 7m-3-7V5m0 7h7m2-5v5l4 2"/>']
};

function balanceIcon(name) {
  return `<svg class="balance-category-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(continuityIcons[name] || continuityIcons.folder)[1]}</svg>`;
}

function balancePlainLabel(label) {
  return String(label ?? "").replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").trim() || String(label ?? "");
}

function financeCategoryIcon(category) {
  const saved = JSON.parse(financeStore.getItem("finance_category_icons") || "[]").find(row => row.nom === category);
  if (saved) return saved.icone;
  const normalized = financeLabel(category);
  return Object.entries({home: /logement|maison|loyer/, bolt: /energie|electricite/, bag: /course|shopping|restauration/,
    car: /transport|carburant/, heart: /sante/, wallet: /banque|financ/}).find(([, pattern]) => pattern.test(normalized))?.[0] || "folder";
}

function editFinanceCategoryIcon(category) {
  const icon = financeCategoryIcon(category);
  financePlannerForm("Icône de " + balancePlainLabel(category), `
    <label>Icône <select name="icone" class="modal-input">${Object.entries(continuityIcons).map(([key, item]) =>
      `<option value="${key}" ${key === icon ? "selected" : ""}>${item[0]}</option>`).join("")}</select></label>`,
  async data => {
    const rows = JSON.parse(financeStore.getItem("finance_category_icons") || "[]");
    const previous = rows.find(row => row.nom === category);
    await financeStore.write({finance_category_icons: JSON.stringify([...rows.filter(row => row.nom !== category),
      {id: previous?.id || financeId(), nom: category, icone: data.get("icone")}])});
  });
}

function financeCashHistory() {
  return JSON.parse(financeStore.getItem("finance_cash_history") || "[]");
}

function financeCashChange(current, mode, amount) {
  if (!finiteFinance(amount) || Number(amount) < 0 || !["solde", "ajout", "retrait"].includes(mode) ||
    (mode !== "solde" && budgetCents(amount) <= 0)) throw Error("Montant invalide.");
  const old = budgetCents(current);
  const cents = budgetCents(amount);
  const next = mode === "solde" ? cents : old + (mode === "ajout" ? cents : -cents);
  if (!Number.isSafeInteger(next) || next < 0) throw Error("Le solde des espèces serait négatif ou invalide.");
  return {delta: next - old, solde: next};
}

function editEspeces(mode = "solde") {
  const title = {solde: "Modifier le solde d’espèces", ajout: "Ajouter des espèces", retrait: "Retirer des espèces"}[mode];
  financePlannerForm(title, `
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0" required value="${mode === "solde" ? escapeFinance(window.especes) : ""}"></label>
    <label>Motif <input class="modal-input" name="motif" maxlength="160"></label>`,
  async data => {
    const next = financeCashChange(financeStore.getItem("especes") || "0", mode, data.get("montant"));
    if (!next.delta) return;
    const history = [...financeCashHistory(), {id: financeId(), date: getDateAujourdhui(), type: mode, motif: data.get("motif").trim(), ...next}];
    await financeStore.write({especes: String(next.solde / 100), finance_cash_history: JSON.stringify(history)});
  });
}

function balanceBankSavings() {
  const data = financeFlowData();
  const date = getDateAujourdhui();
  return financeAccounts().filter(row => row.usage === "epargne").map(account => ({
    account, actual: budgetForecast({...data, account, asOf: date, through: date})?.real
  }));
}

function balanceSavingsTotal() {
  const accounts = balanceBankSavings();
  return accounts.reduce((sum, item) => sum + (item.actual ?? 0), budgetCents(window.especes)) / 100;
}

function renderContinuitySavings() {
  const list = document.getElementById("balance-savings-accounts");
  const cash = document.getElementById("balance-cash-history");
  const accounts = balanceBankSavings();
  list.replaceChildren();
  cash.replaceChildren();
  if (!accounts.length) plannerRowFinance(list, "Aucun compte d’épargne configuré", "Ajoutez un livret dans Comptes. Le registre historique reste accessible.", []);
  for (const {account, actual} of accounts) {
    plannerRowFinance(list, account.nom, actual == null ? "Solde de référence futur" : balanceMoney(actual),
      [["Historique", () => showFinanceAccountMovements(account)],
        ["Versement", () => editFinanceTransfer(null, {destination: account.id, nom: "Versement épargne"})],
        ["Retrait", () => editFinanceTransfer(null, {source: account.id, nom: "Retrait épargne"})]]);
  }
  setText("especesValue", euro(window.especes));
  setText("epargneTotalePage", euro(accounts.reduce((sum, row) => sum + (row.actual ?? 0), budgetCents(window.especes)) / 100));
  const history = financeCashHistory().slice().reverse();
  if (!history.length) plannerRowFinance(cash, "Aucune nouvelle opération d’espèces", "Le solde historique est conservé.", []);
  for (const row of history) plannerRowFinance(cash, row.motif || ({solde: "Ajustement", ajout: "Ajout", retrait: "Retrait"}[row.type]),
    row.date + " · " + balanceMoney(row.delta) + " · Solde " + balanceMoney(row.solde), []);
}

function financeExpensePeriod(row) {
  return financeDate(row)?.slice(0, 7) || (/^\d{4}-\d{2}$/.test(row.mois || "") ? row.mois : "");
}

function renderContinuityExpenses() {
  const form = document.getElementById("balance-expense-filters");
  const list = document.getElementById("balance-expense-list");
  const account = form.elements.account.value;
  const category = form.elements.category.value;
  form.elements.account.innerHTML = '<option value="">Tous les comptes</option><option value="unassigned">Sans compte</option>' +
    financeAccounts().map(row => `<option value="${escapeFinance(row.id)}">${escapeFinance(row.nom)}</option>`).join("");
  form.elements.account.value = [...form.elements.account.options].some(option => option.value === account) ? account : "";
  const available = financeExternal(window.depensesDetail);
  const categories = [...new Set([...getCategoriesFinance(), ...available.map(row => row.categorie).filter(Boolean)])];
  form.elements.category.innerHTML = '<option value="">Toutes les catégories</option>' +
    categories.map(row => `<option value="${escapeFinance(row)}">${escapeFinance(balancePlainLabel(row))}</option>`).join("");
  form.elements.category.value = categories.includes(category) ? category : "";
  const month = form.elements.month.value || getMoisBudget();
  form.elements.month.value = month;
  const rows = available.filter(row => {
    const period = financeExpensePeriod(row);
    return (form.elements.period.value === "all" || (form.elements.period.value === "undated" ? !financeDate(row) : period === month)) &&
      (!form.elements.account.value || (form.elements.account.value === "unassigned" ? !row.compteId : sameFinanceId(row.compteId, form.elements.account.value))) &&
      (!form.elements.category.value || row.categorie === form.elements.category.value) &&
      (!form.elements.type.value || row.type === form.elements.type.value);
  }).sort((a, b) => String(financeDate(b)).localeCompare(String(financeDate(a))));
  list.replaceChildren();
  if (!rows.length) plannerRowFinance(list, "Aucune dépense pour ces filtres", "", []);
  const counts = new Map();
  for (const row of rows) {
    const date = financeDate(row);
    const kind = row.type === "CB" ? "Carte" : budgetKinds[row.type] || "Dépense";
    const state = date ? (date <= getDateAujourdhui() ? "Débit enregistré" : "À venir") :
      row.type === "fixe" ? "Référence de charge sans débit daté" : "Historique sans date de débit";
    const category = row.categorie || "Autre";
    const bank = financeAccounts().find(item => sameFinanceId(item.id, row.compteId));
    plannerRowFinance(list, row.nom, [date || row.mois, kind, bank?.nom || "Sans compte", balancePlainLabel(category), state,
      (date && bank ? "Montant du débit " : "Montant saisi ") + euro(row.montant), "Quote-part " + euro(budgetExpenseAmount(row))].filter(Boolean).join(" · "),
    [["Modifier", () => modifierDepense(window.depensesDetail.indexOf(row))]]);
    list.lastElementChild.querySelector("strong").insertAdjacentHTML("afterbegin", balanceIcon(financeCategoryIcon(category)));
    counts.set(category, (counts.get(category) || 0) + budgetExpenseAmount(row));
  }
  const analysis = document.getElementById("balance-category-analysis");
  analysis.replaceChildren();
  for (const [category, cents] of [...counts].sort((a,b) => b[1] - a[1])) {
    plannerRowFinance(analysis, balancePlainLabel(category), euro(cents), [["Icône", () => editFinanceCategoryIcon(category)]]);
    analysis.lastElementChild.querySelector("strong").insertAdjacentHTML("afterbegin", balanceIcon(financeCategoryIcon(category)));
  }
}

function balanceAtelierMargins(items) {
  return items.reduce((result, row) => {
    if (row.statut === "vendu") result.realise += calculMarge(row);
    else if (Number(row.vente) > 0) result.potentiel += calculMarge(row);
    return result;
  }, {realise: 0, potentiel: 0});
}

function showAtelierLinks(device) {
  const eligible = rows => financeExternal(rows).filter(row => row.id != null &&
    !window.atelier.some(other => other.id !== device.id && [other.achatTransactionId, other.venteTransactionId].includes(String(row.id))));
  const field = (name, rows) => '<option value="">Aucune transaction</option>' + rows.map(row =>
    `<option value="${escapeFinance(row.id)}" ${String(row.id) === device[name] ? "selected" : ""}>${escapeFinance(row.nom)} · ${euro(row.montant)}</option>`).join("");
  financePlannerForm("Associer les mouvements bancaires", `
    <p>Les associations ne créent aucune transaction ni écriture de solde.</p>
    <label>Achat <select class="modal-input" name="achat">${field("achatTransactionId", eligible(window.depensesDetail))}</select></label>
    <label>Vente <select class="modal-input" name="vente">${field("venteTransactionId", eligible(window.revenusDetail))}</select></label>`,
  async data => {
    const row = window.atelier.find(item => item.id === device.id);
    if (!row) throw Error("Appareil introuvable.");
    row.achatTransactionId = data.get("achat");
    row.venteTransactionId = data.get("vente");
    await saveAll();
  });
}

function renderContinuityAtelier() {
  const margin = balanceAtelierMargins(getAppareilsDuMois());
  setText("atelierRealise", euro(margin.realise));
  setText("atelierPotentiel", euro(margin.potentiel));
}
