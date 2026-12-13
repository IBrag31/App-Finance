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
  if (!planned) {
    balanceExpenseState.month = financeExpensePeriod(row) || getMoisBudget();
    balanceExpenseState.scope = financeJoint(financeAccounts().find(account => sameFinanceId(account.id,row.compteId))) ? "joint" : "budget";
    balanceExpenseState.filters = {};
  }
  showSection("depenses");
  renderContinuityExpenses();
}

function balanceOperationCatalog() {
  const accounts = new Map(financeAccounts().map(row => [String(row.id), row]));
  const accountName = id => accounts.get(String(id))?.nom || (id === "externe" || String(id).startsWith("externe:") ? "Apport ou compte externe" : "");
  const rows = [];
  const add = (kind, title, amount, date, detail, open, extra = {}) => rows.push({kind, title, amount, date, detail, open, ...extra});
  for (const row of financeExternal(window.depensesDetail)) {
    const date = financeDate(row);
    add("depenses", row.nom, row.montant, date || row.mois, accountName(row.compteId) || "Compte non renseigné",
      () => showBalanceExpense(row), {shared: row.commun || financeJoint(accounts.get(String(row.compteId))),
      category: row.categorie, icon: financeCategoryIcon(row.categorie), state: !date ? "Historique" : date > getDateAujourdhui() ? "Prévue" : "Enregistrée"});
  }
  for (const row of financeExternal(window.revenusDetail)) add("revenus", row.nom, row.montant, financeDate(row) || row.mois,
    accountName(row.compteId), () => showBalanceIncome(row), {icon: "in", state: "Enregistré", shared: financeJoint(accounts.get(String(row.compteId)))});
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
      () => kind === "credit" ? showFinanceCredit(rule) :
        budgetFrequency(rule) !== "ponctuelle" && !budgetIncome(kind) ? showBalanceRecurringExpense(rule) : editFinanceSchedule(rule),
      {category: rule.categorie, shared: rule.commun || financeJoint(accounts.get(String(account))),
        icon: rule.icone || financeCategoryIcon(rule.categorie), state: kind === "credit" ? "Financement" : budgetFrequency(rule) === "ponctuelle" ? "Paiement prévu" :
          balanceRecurringEnded(rule) ? "Récurrence terminée" : "Dépense ou revenu récurrent"});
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

function openBalanceSearch(previous = {}) {
  openModal("Rechercher une opération", `<div class="balance-search">
    <label>Rechercher <input id="balance-search-query" class="modal-input" type="search" autocomplete="off" placeholder="Intitulé, date, catégorie, compte…"></label>
    <label>Type <select id="balance-search-kind" class="modal-input"><option value="">Tout</option>
      <option value="depenses">Dépenses</option><option value="revenus">Revenus</option><option value="epargne">Épargne</option>
      <option value="virements">Virements</option><option value="echeances">Échéances</option></select></label>
    <p id="balance-search-count" aria-live="polite"></p><ul class="finance-list" id="balance-search-results"></ul></div>`);
  const query = document.getElementById("balance-search-query"), kind = document.getElementById("balance-search-kind");
  const results = document.getElementById("balance-search-results");
  const catalog = balanceOperationCatalog();
  query.value = previous.query || "";
  kind.value = previous.kind || "";
  let limit = previous.limit || 50;
  const render = () => {
    const rows = balanceSearchOperations(catalog, query.value, kind.value, balanceState.masked);
    results.replaceChildren();
    setText("balance-search-count", rows.length ? new Intl.NumberFormat("fr-FR").format(rows.length) + " résultat(s)" : "Aucune opération trouvée");
    rows.slice(0, limit).forEach(row => balanceOperationRow(results, {...row,open:() => {
      const current = {query:query.value,kind:kind.value,limit,scroll:document.querySelector("#appModal .modal-box").scrollTop};
      row.open();
      const content = document.getElementById("modalContent");
      const back = document.createElement("button");
      back.type = "button";
      back.className = "balance-button";
      back.textContent = "Retour aux résultats";
      back.onclick = () => openBalanceSearch(current);
      content.prepend(back);
    }}));
    if (rows.length > limit) plannerRowFinance(results, "Autres résultats", "", [["Afficher plus", () => { limit += 50; render(); }]]);
  };
  query.oninput = kind.onchange = () => { limit = 50; render(); };
  render();
  query.focus({preventScroll:true});
  if (previous.scroll) document.querySelector("#appModal .modal-box").scrollTop = previous.scroll;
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
  const monthPicker = document.getElementById("balance-expense-month");
  monthPicker.value = month;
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
  const booked = row => Boolean(financeDate(row)) ||
    state.scope === "budget" && (row.type !== "fixe" || Boolean(financeExpensePeriod(row)));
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
  if (!selected.length) {
    const narrowed = active > 0 || state.scope !== "budget";
    plannerRowFinance(list, narrowed ? "Aucun résultat avec cette sélection" : "Aucune transaction pour ce mois",
      narrowed ? "Des opérations peuvent être masquées par le périmètre ou les filtres." : "",
      [["Voir tout", () => { state.scope = "budget"; state.filters = narrowed ? {} : {all:true}; renderContinuityExpenses(); }]]);
  }
  for (const row of selected) balanceOperationRow(list, {title:row.nom, amount:amount(row), date:financeDate(row) || row.mois,
    detail:!row.compteId ? "Compte non renseigné" : "", shared:row.commun, icon:financeCategoryIcon(row.categorie), state:financeExpenseExceptional(row) ? "Exceptionnelle" :
      !financeDate(row) ? "Historique sans date de débit" : "", open:() => showBalanceExpense(row)});
  const planned = document.getElementById("balance-expense-planned-list");
  renderBalanceCalendarRows(planned, balanceCalendarEvents(from, to, id => balanceExpenseAccountMatches(id, accounts) &&
    (!filters.account || sameFinanceId(id, filters.account))).filter(row => row.due), true);
  const categories = new Map();
  for (const row of selected.filter(booked)) {
    const category = row.categorie || "Autre";
    categories.set(category, (categories.get(category) || 0) + budgetCents(amount(row)));
  }
  const period = filters.all ? "Tout l’historique" : custom ? "Période personnalisée" : balanceMonthLabel(month);
  renderBalanceRecurringExpenses();
  renderBalanceExpenseAnalysis(categories, total, period);
  renderBalanceExpenseAnalysis(categories, total, period, "balance-category-overview");
}

const balanceCategoryPalette = ["#D4B77D", "#C5F5DB", "#85AC96", "#72BDA4", "#B6A88A", "#94D1BC", "#9EBD8A"];

function balanceCategoryColor(category) {
  const saved = JSON.parse(financeStore.getItem("finance_category_icons") || "[]").find(row => row.nom === category)?.couleur;
  if (balanceCategoryPalette.includes(saved)) return saved;
  const hash = [...balanceSearchText(category)].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)) >>> 0, 0);
  return balanceCategoryPalette[hash % balanceCategoryPalette.length];
}

function renderBalanceExpenseAnalysis(categories, total, period, target = "balance-category-analysis") {
  const node = document.getElementById(target);
  const entries = [...categories].sort((a,b) => (balanceState.masked ? 0 : b[1] - a[1]) || a[0].localeCompare(b[0]));
  const state = balanceExpenseState;
  if (!categories.has(state.category)) state.category = "";
  const visible = !balanceState.masked && total > 0;
  node.innerHTML = `<div class="balance-panel-heading"><p>${escapeFinance(period)}</p>
    <button class="balance-button" data-category-manage type="button">Catégories</button></div>
    ${visible ? '<div class="balance-category-ring"><svg viewBox="0 0 120 120" aria-hidden="true"></svg><div></div></div>' : ""}
    <ul class="finance-list"></ul><div class="balance-inline-actions"></div>`;
  node.querySelector("[data-category-manage]").onclick = openBalanceCategories;
  const setCategory = category => {
    state.category = state.category === category ? "" : category;
    renderBalanceExpenseAnalysis(categories, total, period, target);
    [...node.querySelectorAll("[data-category-index]")].find(button => Number(button.dataset.categoryIndex) === entries.findIndex(entry => entry[0] === category))?.focus();
  };
  if (visible) {
    const svg = node.querySelector("svg"), positive = entries.reduce((sum, [,amount]) => sum + Math.max(0, amount), 0);
    let offset = 0;
    for (const [category, cents] of entries.filter(([, value]) => value > 0)) {
      const segment = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      const size = cents / positive * 100;
      for (const [name,value] of Object.entries({cx:60,cy:60,r:48,pathLength:100,fill:"none",stroke:balanceCategoryColor(category),
        "stroke-width":14,"stroke-dasharray":size+" "+(100-size),"stroke-dashoffset":-offset,
        opacity:!state.category || state.category === category ? 1 : .24})) segment.setAttribute(name,value);
      segment.addEventListener("click", () => setCategory(category));
      svg.append(segment);
      offset += size;
    }
    const center = node.querySelector(".balance-category-ring div");
    center.textContent = (state.category ? balancePlainLabel(state.category) + " · " : "") + balanceMoney(state.category ? categories.get(state.category) : total);
  }
  const list = node.querySelector("ul");
  if (!entries.length) plannerRowFinance(list, "Aucune dépense pour cette période", "", []);
  entries.forEach(([category, cents], index) => {
    const row = document.createElement("li"), button = document.createElement("button");
    button.type = "button";
    button.className = "balance-category-select";
    button.dataset.categoryIndex = index;
    button.setAttribute("aria-pressed", String(state.category === category));
    const percent = total > 0 ? Math.max(0, cents / total * 100) : 0;
    button.innerHTML = `<span>${balanceIcon(financeCategoryIcon(category))}${escapeFinance(balancePlainLabel(category))}</span>
      <strong>${balanceMoney(cents)}${visible ? " · " + Math.round(percent) + " %" : ""}</strong>
      ${visible ? `<progress max="100" value="${Math.min(100, percent)}" aria-label="Part de la catégorie" style="accent-color:${balanceCategoryColor(category)}"></progress>` : ""}`;
    button.onclick = () => setCategory(category);
    row.append(button);
    list.append(row);
  });
  if (state.category) {
    const actions = document.createElement("ul");
    actions.className = "finance-list";
    node.querySelector(".balance-inline-actions").append(actions);
    plannerRowFinance(actions, "Catégorie sélectionnée", balancePlainLabel(state.category), [
      ["Voir les transactions", () => { state.filters.category = state.category; showSection("depenses"); renderContinuityExpenses(); document.getElementById("balance-transactions").scrollIntoView(); }],
      ["Vue globale", () => setCategory(state.category)]]);
  }
}

function openBalanceCategories() {
  openModal("Catégories de dépenses", '<ul class="finance-list" id="balance-category-editor"></ul>');
  const list = document.getElementById("balance-category-editor");
  plannerRowFinance(list, "Catégories", "", [["Ajouter", () => editBalanceCategory()]]);
  for (const category of new Set([...getCategoriesFinance(), ...window.depensesDetail.map(row => row.categorie).filter(Boolean)])) {
    plannerRowFinance(list, balancePlainLabel(category), "", [["Modifier", () => editBalanceCategory(category)],
      ["Transactions", () => { balanceExpenseState.filters = {category, all:true}; renderContinuityExpenses(); closeModal(); }]]);
  }
}

function editBalanceCategory(category) {
  const custom = window.categoriesPersonnalisees.includes(category);
  financePlannerForm(category ? "Modifier la catégorie" : "Créer une catégorie", `
    <label>Intitulé <input class="modal-input" name="nom" maxlength="80" required value="${escapeFinance(category)}" ${category && !custom ? "readonly" : ""}></label>
    <label>Icône <select name="icone" class="modal-input">${Object.entries(continuityIcons).map(([id,[label]]) =>
      `<option value="${id}" ${financeCategoryIcon(category) === id ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label>Couleur <select name="couleur" class="modal-input">${balanceCategoryPalette.map((color,i) =>
      `<option value="${color}" ${color === balanceCategoryColor(category) ? "selected" : ""}>${["Champagne","Menthe","Sauge","Émeraude doux","Sable","Vert d’eau","Sauge claire"][i]}</option>`).join("")}</select></label>
    ${custom ? `<label>Réaffecter vers <select class="modal-input" name="replacement"><option value="">Conserver le libellé dans l’historique</option>
      ${getCategoriesFinance().filter(name => name !== category).map(name => `<option value="${escapeFinance(name)}">${escapeFinance(balancePlainLabel(name))}</option>`).join("")}</select></label>
      <label><input type="checkbox" name="remove"> Retirer des catégories personnalisées</label>` : ""}`, async data => {
    const name = data.get("nom").trim(), remove = custom && data.has("remove"), destination = remove ? data.get("replacement") : name;
    if (!name || !remove && name !== category && getCategoriesFinance().includes(name)) throw Error("Choisissez un intitulé unique.");
    if (remove && !confirm("Retirer cette catégorie personnalisée ? Les transactions seront conservées.")) throw Error("Suppression annulée.");
    const registered = window.categoriesPersonnalisees.filter(row => row !== category);
    if (!remove && (custom || !category)) registered.push(name);
    const icons = JSON.parse(financeStore.getItem("finance_category_icons") || "[]").filter(row => row.nom !== category || remove && !destination);
    if (!remove) icons.push({id:financeId(),nom:name,icone:data.get("icone"),couleur:data.get("couleur")});
    const patch = {categoriesFinance:JSON.stringify(registered),finance_category_icons:JSON.stringify(icons)};
    if (category && destination && category !== destination) {
      const update = rows => JSON.stringify(rows.map(row => row.categorie === category ? {...row,categorie:destination} : row));
      patch.depensesDetail = update(window.depensesDetail);
      patch.finance_echeances = update(financeSchedules());
    }
    await financeStore.write(patch);
  });
}


function balanceOperationError(message) {
  const modal = document.getElementById("appModal");
  if (modal.classList.contains("hidden")) { showToast(message); return; }
  let alert = modal.querySelector("[data-operation-error]");
  if (!alert) {
    alert = document.createElement("p");
    alert.dataset.operationError = "";
    alert.setAttribute("role", "alert");
    modal.querySelector("#modalContent").append(alert);
  }
  alert.textContent = message;
}
