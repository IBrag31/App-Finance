"use strict";

function showBalanceExpense(row) {
  const account = financeAccounts().find(item => sameFinanceId(item.id, row.compteId));
  const date = financeDate(row);
  const gross = budgetCents(row.montant), personal = budgetCents(budgetExpenseAmount(row));
  openModal(row.nom || "Dépense", '<ul class="finance-list" id="balance-expense-detail"></ul>');
  const list = document.getElementById("balance-expense-detail");
  for (const [label, value] of [
    ["Statut", !date ? "Historique sans date de débit" : date > getDateAujourdhui() ? "Prévue" : "Enregistrée"],
    ["Date", date ? balanceFormatDate(date) : row.mois ? balanceMonthLabel(row.mois) : "Non renseignée"],
    ["Compte", account?.nom || (row.compteId === "externe" ? "Compte externe" : "Sans compte")],
    ["Catégorie", balancePlainLabel(row.categorie || "Autre")],
    ["Montant intégral", balanceMoney(gross)],
    ...(row.commun ? [["Quote-part personnelle", balanceMoney(personal)], ["Autre quote-part", balanceMoney(gross - personal)]] : [])
  ]) plannerRowFinance(list, label, value, []);
  plannerRowFinance(list, "Actions", "", [["Modifier", () => modifierDepense(window.depensesDetail.findIndex(item => item.id === row.id))]]);
}

function announceBalanceExpense(row, planned = false) {
  const notice = document.getElementById("balance-expense-notice");
  notice.hidden = false;
  notice.firstElementChild.textContent = planned ? "Échéance planifiée. Elle est visible dans le calendrier." :
    "Dépense enregistrée. Retrouvez-la dans les transactions.";
  notice.querySelector("button").onclick = () => {
    if (!planned) { showBalanceExpense(row); return; }
    balanceCalendar.month = row.date.slice(0, 7);
    balanceCalendar.monthDay = row.date;
    selectBalanceAccount("");
    showSection("calendrier");
  };
  showSection("depenses");
}

function balanceOperationCatalog() {
  const accounts = new Map(financeAccounts().map(row => [String(row.id), row]));
  const accountName = id => accounts.get(String(id))?.nom || (id === "externe" || String(id).startsWith("externe:") ? "Apport ou compte externe" : "");
  const rows = [];
  const add = (kind, title, amount, date, detail, open, extra = {}) => rows.push({kind, title, amount, date, detail, open, ...extra});
  for (const row of financeExternal(window.depensesDetail)) {
    const date = financeDate(row);
    add("depenses", row.nom, row.montant, date || row.mois, accountName(row.compteId),
      () => showBalanceExpense(row), {shared: row.commun || financeJoint(accounts.get(String(row.compteId))),
      category: row.categorie, icon: financeCategoryIcon(row.categorie), state: !date ? "Historique" : date > getDateAujourdhui() ? "Prévue" : "Enregistrée"});
  }
  for (const row of financeExternal(window.revenusDetail)) add("revenus", row.nom, row.montant, financeDate(row) || row.mois,
    accountName(row.compteId), () => modifierRevenu(row), {icon: "in", state: "Enregistré", shared: financeJoint(accounts.get(String(row.compteId)))});
  for (const [index, row] of window.epargneHistorique.entries()) add("epargne", row.type === "retrait" ? "Retrait d’épargne" : "Versement d’épargne",
    row.montant, financeDate(row) || row.mois, row.motif, () => modifierEpargne(index), {icon: "save"});
  for (const row of financeCashHistory()) add("epargne", ({ajout:"Ajout d’espèces", retrait:"Retrait d’espèces", solde:"Correction du solde d’espèces"})[row.type],
    row.delta / 100, row.date, row.motif, () => {
      openModal("Mouvement d’espèces", '<ul class="finance-list" id="search-cash-detail"></ul>');
      plannerRowFinance(document.getElementById("search-cash-detail"), balanceFormatDate(row.date), euro(row.delta / 100) + " · " + (row.motif || "Sans motif"), []);
    }, {icon: "cash"});
  for (const row of financeTransfers()) {
    const target = accounts.get(String(row.destination)), source = accounts.get(String(row.source));
    const joint = financeJoint(target) ? target : financeJoint(source) ? source : null;
    const person = financeHousehold(joint)?.participants.find(person => person.id === row.participantId);
    add("virements", row.nom, row.montant, row.debit, [accountName(row.source), accountName(row.destination), person?.nom].filter(Boolean).join(" · "),
      () => row.participationKey && joint ? showFinanceJoint(joint, row.credit.slice(0, 7)) : editFinanceTransfer(row),
      {shared: Boolean(joint), icon: "cycle", state: row.credite ? "Réalisé" : row.debite ? "Débit constaté" : "Prévu"});
  }
  for (const rule of financeContributions()) {
    const joint = accounts.get(String(rule.destination));
    if (!joint) continue;
    add("virements", rule.nom, rule.montant, rule.date, accountName(rule.destination),
      () => editFinanceContribution(joint, rule), {shared: true, icon: "people", state: "Règle de participation"});
  }
  const linked = [...window.depensesDetail, ...window.revenusDetail];
  for (const rule of financeSchedules()) {
    const kind = budgetKind(rule);
    if (kind !== "credit" && budgetFrequency(rule) === "ponctuelle" && linked.some(row => hasScheduleFinance(row, rule))) continue;
    const account = budgetOccurrenceAccount(rule, getDateAujourdhui());
    add("echeances", rule.nom, rule.montant, rule.date, accountName(account),
      () => kind === "credit" ? showFinanceCredit(rule) : editFinanceSchedule(rule),
      {category: rule.categorie, shared: rule.commun || financeJoint(accounts.get(String(account))),
        icon: rule.icone || financeCategoryIcon(rule.categorie), state: kind === "credit" ? "Financement" : "Règle d’échéance"});
  }
  return rows.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

const balanceSearchText = value => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();

function balanceSearchOperations(rows, query, kind, masked) {
  const normalized = balanceSearchText(query);
  const number = /^[+-]?[\d ]+(?:[,.]\d{1,2})?\s*€?$/.test(normalized)
    ? Number(normalized.replace(/[ €]/g, "").replace(",", ".")) : NaN;
  return rows.filter(row => {
    if (kind && row.kind !== kind) return false;
    const text = balanceSearchText([row.title, row.date, balanceFormatDate(row.date), row.detail, row.category, row.kind, row.state].join(" "));
    return normalized.split(" ").every(word => text.includes(word)) ||
      (!masked && Number.isFinite(number) && budgetCents(row.amount) === budgetCents(number));
  });
}

function balanceOperationRow(list, row) {
  const item = document.createElement("li"), button = document.createElement("button");
  button.type = "button";
  button.className = "balance-calendar-row balance-operation-row";
  button.innerHTML = `${balanceIcon(row.icon || "folder")}<span><strong>${escapeFinance(row.title || "Opération")}</strong>
    <small>${escapeFinance([row.date?.length === 7 ? balanceMonthLabel(row.date) : row.date && balanceFormatDate(row.date), row.detail, row.state].filter(Boolean).join(" · "))}</small></span>
    <span class="balance-calendar-money">${row.amount == null ? "" : euro(row.amount)} ${row.shared ? balanceIcon("people") + '<span class="balance-sr">Commune</span>' : ""}
    <span aria-hidden="true">›</span></span>`;
  button.onclick = row.open;
  item.append(button);
  list.append(item);
}

function openBalanceSearch() {
  openModal("Rechercher une opération", `<div class="balance-search">
    <label>Rechercher <input id="balance-search-query" class="modal-input" type="search" autocomplete="off" placeholder="Intitulé, date, catégorie, compte…"></label>
    <label>Type <select id="balance-search-kind" class="modal-input"><option value="">Tout</option>
      <option value="depenses">Dépenses</option><option value="revenus">Revenus</option><option value="epargne">Épargne</option>
      <option value="virements">Virements</option><option value="echeances">Échéances</option></select></label>
    <p id="balance-search-count" aria-live="polite"></p><ul class="finance-list" id="balance-search-results"></ul></div>`);
  const query = document.getElementById("balance-search-query"), kind = document.getElementById("balance-search-kind");
  const results = document.getElementById("balance-search-results");
  const catalog = balanceOperationCatalog();
  let limit = 50;
  const render = () => {
    const rows = balanceSearchOperations(catalog, query.value, kind.value, balanceState.masked);
    results.replaceChildren();
    setText("balance-search-count", rows.length ? new Intl.NumberFormat("fr-FR").format(rows.length) + " résultat(s)" : "Aucune opération trouvée");
    rows.slice(0, limit).forEach(row => balanceOperationRow(results, row));
    if (rows.length > limit) plannerRowFinance(results, "Autres résultats", "", [["Afficher plus", () => { limit += 50; render(); }]]);
  };
  query.oninput = kind.onchange = () => { limit = 50; render(); };
  render();
  query.focus();
}
