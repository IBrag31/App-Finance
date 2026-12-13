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

const balanceExpenseState = {month: "", scope: "budget", filters: {}, category: ""};

function balanceExpenseClass(row) {
  return financeExpenseFixed(row) ? "fixe" : ["variable", "courante"].includes(financeExpenseNature(row)) ? "variable" : "unknown";
}

function balanceExpenseAccountMatches(id, accounts) {
  const account = accounts.get(String(id));
  const scope = balanceExpenseState.scope;
  return scope === "budget" || (Boolean(account) && (scope === "joint" ? financeJoint(account) : financePersonal(account)));
}

function selectBalanceExpenseScope(scope) {
  balanceExpenseState.scope = scope;
  balanceExpenseState.filters.account = "";
  balanceExpenseState.category = "";
  renderContinuityExpenses();
}

function openBalanceJointExpenses(id) {
  balanceExpenseState.scope = "joint";
  balanceExpenseState.month = getDateAujourdhui().slice(0, 7);
  balanceExpenseState.filters = {account: String(id)};
  balanceExpenseState.category = "";
  showSection("depenses");
  renderContinuityExpenses();
}

function shiftBalanceExpenseMonth(offset) {
  const date = new Date((balanceExpenseState.month || getMoisBudget()) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  balanceExpenseState.month = date.toISOString().slice(0, 7);
  balanceExpenseState.filters.from = balanceExpenseState.filters.to = "";
  renderContinuityExpenses();
}

function selectExpenseNature(type) {
  const filters = balanceExpenseState.filters;
  filters.type = filters.type === type ? "" : type;
  renderContinuityExpenses();
}

function editBalanceExpenseFilters() {
  const filters = balanceExpenseState.filters;
  const options = (values, value) => values.map(([key,label]) =>
    `<option value="${escapeFinance(key)}" ${key === value ? "selected" : ""}>${escapeFinance(label)}</option>`).join("");
  const select = (name, label, entries) => `<label>${label}<select name="${name}" class="modal-input">${options(entries, filters[name] || "")}</select></label>`;
  financePlannerForm("Filtrer les transactions", `
    ${select("type","Nature",[["","Toutes"],["fixe","Fixes"],["variable","Variables"],["unknown","À classer"]])}
    ${select("shared","Propriété",[["","Toutes"],["joint","Communes"],["personal","Personnelles"]])}
    ${select("exceptional","Budget",[["","Toutes"],["yes","Exceptionnelles"],["no","Courantes"]])}
    ${select("account","Compte",[["","Tous"],["externe","Compte externe"],["unassigned","Sans compte"],
      ...financeAccounts().map(row => [String(row.id),row.nom])])}
    ${select("category","Catégorie",[["","Toutes"],...getCategoriesFinance().map(row => [row,balancePlainLabel(row)])])}
    ${select("payment","Moyen de paiement",[["","Tous"],["card","Carte et Apple Pay"],["other","Autres ou non renseignés"]])}
    <label>Du <input type="date" name="from" class="modal-input" value="${filters.from || ""}"></label>
    <label>Au <input type="date" name="to" class="modal-input" value="${filters.to || ""}"></label>
    <label><input type="checkbox" name="all" ${filters.all ? "checked" : ""}> Tout l’historique</label>
    <button class="balance-button" id="balance-reset-expense-filters" type="button">Réinitialiser</button>`, data => {
      if (data.get("from") && data.get("to") && data.get("from") > data.get("to")) throw Error("La fin précède le début.");
      balanceExpenseState.filters = Object.fromEntries(data);
      balanceExpenseState.category = "";
  });
  document.getElementById("balance-reset-expense-filters").onclick = () => {
    balanceExpenseState.filters = {};
    balanceExpenseState.category = "";
    renderContinuityExpenses();
    closeModal();
  };
}

function renderContinuityExpenses() {
  const state = balanceExpenseState, filters = state.filters;
  const today = getDateAujourdhui();
  const month = state.month ||= getMoisBudget();
  const accounts = new Map(financeAccounts().map(row => [String(row.id), row]));
  const custom = Boolean(filters.from || filters.to);
  const from = filters.from || month + "-01", to = filters.to || monthControlsFinance(month).end;
  document.getElementById("balance-expense-scope").value = state.scope;
  setText("balance-expense-month", balanceMonthLabel(month));
  const active = Object.values(filters).filter(Boolean).length;
  setText("balance-expense-filter-button", active ? "Filtres (" + active + ")" : "Filtres");
  const amount = row => state.scope === "budget" ? budgetExpenseAmount(row) : Number(row.montant);
  const rows = financeExternal(window.depensesDetail).filter(row => {
    const date = financeDate(row), category = row.categorie || "Autre";
    return date <= today && (state.scope === "budget" ? row.commun || !financeJoint(accounts.get(String(row.compteId))) : Boolean(date)) &&
      balanceExpenseAccountMatches(row.compteId, accounts) &&
      (filters.all || (custom ? date && (!filters.from || date >= from) && (!filters.to || date <= to) : financeExpensePeriod(row) === month)) &&
      (!filters.shared || Boolean(row.commun) === (filters.shared === "joint")) &&
      (!filters.exceptional || financeExpenseExceptional(row) === (filters.exceptional === "yes")) &&
      (!filters.account || (filters.account === "unassigned" ? !row.compteId : sameFinanceId(row.compteId, filters.account))) &&
      (!filters.category || category === filters.category) &&
      (!filters.payment || Boolean(row.type === "CB" || row.carte) === (filters.payment === "card"));
  }).sort((a,b) => (financeDate(b) || b.mois || "").localeCompare(financeDate(a) || a.mois || ""));
  const booked = row => Boolean(financeDate(row)) || row.type !== "fixe" && state.scope === "budget";
  const totalOf = items => items.filter(booked).reduce((sum, row) => sum + budgetCents(amount(row)), 0);
  const classes = ["fixe","variable","unknown"].map(type => totalOf(rows.filter(row => balanceExpenseClass(row) === type)));
  const selected = rows.filter(row => !filters.type || balanceExpenseClass(row) === filters.type);
  const total = totalOf(selected);
  setText("balance-expense-total", balanceMoney(total));
  for (const [index, button] of [...document.querySelectorAll("[data-expense-type]")].entries()) {
    button.setAttribute("aria-pressed", String(filters.type === button.dataset.expenseType));
    button.querySelector("strong").textContent = balanceMoney(classes[index]);
  }
  const bar = document.getElementById("balance-expense-bar");
  bar.hidden = balanceState.masked || !classes.some(value => value > 0);
  bar.innerHTML = bar.hidden ? "" : classes.map(value => `<span style="flex:${Math.max(0, value)}"></span>`).join("");
  const list = document.getElementById("balance-expense-list");
  list.replaceChildren();
  if (!selected.length) plannerRowFinance(list, "Aucune transaction", "", []);
  for (const row of selected) balanceOperationRow(list, {title:row.nom, amount:amount(row), date:financeDate(row) || row.mois,
    shared:row.commun, icon:financeCategoryIcon(row.categorie), state:financeExpenseExceptional(row) ? "Exceptionnelle" :
      !financeDate(row) ? "Historique sans date de débit" : "", open:() => showBalanceExpense(row)});
  const planned = document.getElementById("balance-expense-planned-list");
  renderBalanceCalendarRows(planned, balanceCalendarEvents(from, to, id => balanceExpenseAccountMatches(id, accounts) &&
    (!filters.account || sameFinanceId(id, filters.account))).filter(row => row.due), true);
  const categories = new Map();
  for (const row of selected.filter(booked)) {
    const category = row.categorie || "Autre";
    categories.set(category, (categories.get(category) || 0) + budgetCents(amount(row)));
  }
  renderBalanceExpenseAnalysis(categories, total, filters.all ? "Tout l’historique" : custom ? "Période personnalisée" : balanceMonthLabel(month));
}
