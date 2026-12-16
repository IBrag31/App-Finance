"use strict";

function openExpenseCalendar(date) {
  balanceCalendar.month = date.slice(0, 7);
  balanceCalendar.monthDay = date;
  closeModal();
  selectBalanceAccount("");
  showSection("calendrier");
}

function showBalanceExpense(row, back) {
  row = window.depensesDetail.find(item => sameFinanceId(item.id, row.id)) || row;
  const rules = financeSchedules().filter(rule => sameFinanceId(rule.referenceBudgetId,row.id) || hasScheduleFinance(row,rule));
  const active = rules.find(rule => !balanceRecurringEnded(rule) && !rule.financement?.cloture &&
    (budgetFrequency(rule) !== "ponctuelle" || rule.date >= getDateAujourdhui()));
  const rule = active || rules.at(-1);
  const next = active && balanceRecurringOccurrences(active).next;
  const accountId = next?.compteId || rule?.compteId || row.compteId;
  const account = financeAccounts().find(item => sameFinanceId(item.id,accountId));
  const date = financeDate(row);
  openModal(row.nom || "Dépense", '<div id="balance-expense-heading" class="balance-detail-heading"></div><ul class="finance-list" id="balance-expense-detail"></ul><div id="balance-expense-actions" class="balance-action-grid"></div><details id="balance-expense-more"><summary>Autres actions</summary><ul class="finance-list"></ul></details>');
  const heading = document.getElementById("balance-expense-heading");
  heading.innerHTML = balanceIcon(financeCategoryIcon(row.categorie)) + "<strong></strong><span></span>";
  heading.querySelector("strong").textContent = balanceMoney(budgetCents(row.montant));
  heading.querySelector("span").textContent = [balancePlainLabel(row.categorie), {fixe:"Fixe",variable:"Variable",unknown:"À classer"}[balanceExpenseClass(row)]].filter(Boolean).join(" · ");
  const list = document.getElementById("balance-expense-detail");
  const fields = [
    ["Statut", rule?.financement?.cloture ? "Financement terminé" : active ? "Prélèvement programmé" :
      date && date <= getDateAujourdhui() ? "Paiement enregistré" : date ? "Paiement à vérifier" : "Prélèvement non programmé"],
    ["Compte débité", account?.nom || (accountId === "externe" ? "Compte externe" : "Sans compte")],
    ...(date ? [["Date du paiement",balanceFormatDate(date)]] : []),
    ...(row.commun ? [["Ma part",balanceMoney(budgetCents(budgetExpenseAmount(row)))]] : []),
    ...(row.carte ? [["Moyen de paiement",expensePaymentLabel(row.carte)]] : []),
    ...(rule ? [["Premier prélèvement",balanceFormatDate(rule.date)],
      ["Fréquence",rule.mensualisation ? "Mensualisation avec régularisation" : budgetFrequencies[budgetFrequency(rule)]],
      ...(next ? [["Prochain prélèvement",balanceFormatDate(next.date)]] : []),
      ...(rule.fin ? [["Dernier prélèvement",balanceFormatDate(rule.fin)]] : []),
      ...(rule.regularisation ? [["Régularisation",balanceFormatDate(rule.regularisation.date)]] : [])] : [])
  ];
  for (const [label,value] of fields) plannerRowFinance(list,label,value,[]);
  const index = () => window.depensesDetail.findIndex(item => sameFinanceId(item.id,row.id));
  const edit = (program = false) => modifierDepense(index(),updated => showBalanceExpense(updated,back),program);
  const actions = document.getElementById("balance-expense-actions");
  for (const [label,action] of [["Modifier",() => edit()], active ? ["Calendrier",() => openExpenseCalendar(next?.date || active.date)] : ["Programmer",() => edit(true)]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "balance-button";
    button.textContent = label;
    button.onclick = action;
    actions.append(button);
  }
  const secondary = [];
  if (rule) secondary.push(budgetKind(rule) === "credit" ? ["Voir le financement",() => showFinanceCreditDetails(rule)] :
    ["Voir les prélèvements",() => showBalanceRecurringExpense(rule)]);
  if (active && financeBudgetReference(row) && budgetKind(active) !== "credit") secondary.push(["Retirer la programmation",() => stopBalanceRecurringExpense(active,() => showBalanceExpense(row,back))]);
  if (rule && sameFinanceId(rule.referenceBudgetId,row.id)) secondary.push(["Voir les paiements",() => showBalanceRecurringPayments(rule)]);
  secondary.push(["Supprimer",() => supprimerDepense(row,back,() => showBalanceExpense(row,back))]);
  if (back) plannerRowFinance(list,"","",[["Retour à la liste",back]]);
  plannerRowFinance(document.querySelector("#balance-expense-more ul"),"","",secondary);
}

let balanceExpenseNoticeTimer;

function announceBalanceExpense(row, planned = false) {
  const notice = document.getElementById("balance-expense-notice");
  notice.hidden = false;
  clearTimeout(balanceExpenseNoticeTimer);
  balanceExpenseNoticeTimer = setTimeout(() => { notice.hidden = true; }, 5500);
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

  }
  showSection("depenses");
  renderContinuityExpenses();
}

function balanceOperationCatalog() {
  const accounts = new Map(financeAccounts().map(row => [String(row.id), row]));
  const accountName = id => accounts.get(String(id))?.nom || (id === "externe" || String(id).startsWith("externe:") ? "Apport ou compte externe" : "");
  const rows = [];
  const add = (kind, title, amount, date, detail, open, extra = {}) => rows.push({kind, title, amount, date, detail, open, ...extra});
  const schedules = financeSchedules();
  const scheduledReferences = new Set(schedules.filter(rule => rule.referenceBudgetId).map(rule => String(rule.referenceBudgetId)));
  for (const row of financeExternal(window.depensesDetail)) {
    if (financeBudgetReference(row) && scheduledReferences.has(String(row.id))) continue;
    const date = financeDate(row);
    add("depenses", row.nom, row.montant, date || row.mois, accountName(row.compteId) || "Compte non renseigné",
      () => showBalanceExpense(row), {shared: row.commun || financeJoint(accounts.get(String(row.compteId))),
      category: row.categorie, classification: ({fixe:"Fixe",variable:"Variable",unknown:"À classer"})[balanceExpenseClass(row)],
      icon: financeCategoryIcon(row.categorie), state: !date ? "Historique" : date > getDateAujourdhui() ? "Prévue" : "Enregistrée"});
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
  for (const rule of schedules) {
    const kind = budgetKind(rule);
    if (kind !== "credit" && budgetFrequency(rule) === "ponctuelle" && linked.some(row => hasScheduleFinance(row, rule))) continue;
    const account = budgetOccurrenceAccount(rule, getDateAujourdhui());
    add("echeances", rule.nom, rule.montant, rule.date, [accountName(account),rule.financement?.organisme,financeCreditTypes[rule.financement?.type]].filter(Boolean).join(" · "),
      () => kind === "credit" ? showFinanceCreditDetails(rule) :
        budgetFrequency(rule) !== "ponctuelle" && !budgetIncome(kind) ? showBalanceRecurringExpense(rule) : editFinanceSchedule(rule),
      {category: rule.categorie, shared: rule.commun || financeJoint(accounts.get(String(account))),
        icon: rule.icone || financeCategoryIcon(rule.categorie), state: kind === "credit" ? (rule.financement?.cloture ? "Financement terminé" : rule.fin < getDateAujourdhui() ? "Financement à vérifier" : "Financement en cours") : budgetFrequency(rule) === "ponctuelle" ? "Paiement prévu" :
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
    const text = balanceSearchText([row.title, row.date, balanceFormatDate(row.date), row.detail, row.category, row.kind, row.classification, row.state].join(" "));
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

const balanceExpenseState = {month:""};

const balanceAppleExpense = row => row.sourceImport === "apple" || row.carte === "apple";
const balanceExpenseMonth = () => balanceExpenseState.month ||= getMoisBudget();

function pickBalanceExpenseMonth() {
  openModal("Choisir un mois", `<label>Mois <input class="modal-input" id="balance-expense-month-picker" type="month" value="${balanceExpenseMonth()}"></label>
    <button type="button" id="balance-expense-month-apply" class="action-btn-liquid">Afficher</button>`);
  document.getElementById("balance-expense-month-apply").onclick = () => {
    const month = document.getElementById("balance-expense-month-picker").value;
    if (!validDateFinance(month + "-01")) { balanceOperationError("Choisissez un mois valide."); return; }
    balanceExpenseState.month = month;
    renderContinuityExpenses();
    closeModal();
  };
}

function shiftBalanceExpenseMonth(offset) {
  const date = new Date(balanceExpenseMonth() + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  const next = date.toISOString().slice(0,7);
  if (!validDateFinance(next + "-01")) return;
  balanceExpenseState.month = next;
  renderContinuityExpenses();
}

function balanceExpenseRows({month = balanceExpenseMonth(), all = false, kind = "", category = "", account = "", scope = "budget",
  from = "", to = "", shared = "", exceptional = "", payment = "", undated = false} = {}) {
  const accounts = new Map(financeAccounts().map(row => [String(row.id),row]));
  const today = getDateAujourdhui();
  const budget = scope === "budget" && !all && !undated && !from && !to && !["apple","CB"].includes(kind);
  const entries = budget ? balanceMonthlyBudget(month) : financeExternal(window.depensesDetail);
  return entries.filter(row => {
    const date = financeDate(row), bank = accounts.get(String(row.compteId));
    if (undated && date) return false;
    if (!budget && (date > today || (scope === "budget" ? !undated && financeJoint(bank) && !row.commun :
      !date || !bank || financeJoint(bank) !== (scope === "joint")))) return false;
    return (from || to ? date && (!from || date >= from) && (!to || date <= to) : budget || all || financeExpensePeriod(row) === month) &&
      (!kind || (kind === "apple" ? balanceAppleExpense(row) : kind === "CB" ? financeLegacyCard(row) && !balanceAppleExpense(row) : balanceExpenseClass(row) === kind)) &&
      (!category || (row.categorie || "Autre") === category) &&
      (!account || (account === "unassigned" ? !row.compteId : sameFinanceId(account,row.compteId))) &&
      (!shared || Boolean(row.commun) === (shared === "joint")) &&
      (!exceptional || financeExpenseExceptional(row) === (exceptional === "yes")) &&
      (!payment || Boolean(financeLegacyCard(row) || row.carte || balanceAppleExpense(row)) === (payment === "card"));
  }).sort((a,b) => (financeDate(b) || financeExpensePeriod(b)).localeCompare(financeDate(a) || financeExpensePeriod(a)));
}

function balanceExpenseTotal(rows, scope = "budget") {
  return rows.filter(row => row.budgetReference || financeDate(row) || financeExpensePeriod(row))
    .reduce((sum,row) => sum + (scope === "budget" ? row.budgetCentsTotal ?? budgetCents(budgetExpenseAmount(row)) : budgetCents(row.montant)),0);
}

function openBalanceJointExpenses(id) {
  openBalanceExpenseList({scope:"joint",account:String(id),month:getDateAujourdhui().slice(0,7)});
}

function openBalanceExpenseList(options = {}) {
  const month = options.month || balanceExpenseMonth();
  const scope = options.scope || "budget";
  const title = options.category ? balancePlainLabel(options.category) :
    ({fixe:"Dépenses fixes",variable:"Dépenses variables",apple:"Paiements Apple Pay",CB:"Paiements CB",unknown:"Dépenses à classer"})[options.kind] ||
    (options.undated ? "Anciennes dépenses sans date" : scope === "joint" ? "Dépenses du compte commun" : scope === "personal" ? "Débits des comptes personnels" :
      options.all ? "Historique des dépenses" : "Toutes les dépenses");
  openModal(title,`<div class="balance-panel-heading"><p>${options.undated ? "Sans date précise · hors du total si le mois est inconnu" : options.all ? "Tous les mois" : balanceMonthLabel(month)}</p>
    <button type="button" class="balance-button" id="balance-expense-filter-button">Filtrer</button></div>
    <strong id="balance-expense-list-total"></strong><ul class="finance-list" id="balance-expense-list"></ul>`);
  const query = {...options,month};
  const rows = balanceExpenseRows(query);
  if (options.undated) {
    setText("balance-expense-list-total","Montants historiques · " + balanceMoney(rows.reduce((sum,row) => sum + budgetCents(budgetExpenseAmount(row)),0)));
  } else {
    setText("balance-expense-list-total",balanceMoney(balanceExpenseTotal(rows,scope)));
  }
  document.getElementById("balance-expense-filter-button").onclick = () => editBalanceExpenseFilters(query);
  const list = document.getElementById("balance-expense-list");
  if (!rows.length) plannerRowFinance(list,"Aucune opération dans cette liste","",[
    ["Voir toutes les dépenses",() => openBalanceExpenseList({month,all:options.all})]]);
  for (const row of rows) balanceOperationRow(list,{title:row.nom,date:financeDate(row) || financeExpensePeriod(row),
    amount:row.budgetUnknown && !row.montant ? null : scope === "budget" ? (row.budgetCentsTotal ?? budgetCents(budgetExpenseAmount(row)))/100 : Number(row.montant),shared:row.commun,
    icon:financeCategoryIcon(row.categorie),state:row.budgetUnknown ? "Montant à confirmer" : row.budgetEvent ? "Programmé" : row.budgetReference ? "Au budget" : financeExpenseExceptional(row) ? "Exceptionnelle" : "",
    open:() => {
      if (row.budgetEvent) { openBalanceCalendarRow(balanceCalendarEvents(row.budgetEvent.date,row.budgetEvent.date).find(event => event.key === row.budgetEvent.key) || {date:row.date,title:row.nom,cents:row.budgetEvent.cents,state:"Programmé",account:row.compteId,actions:[["Modifier",() => editFinanceOccurrence(row.budgetEvent)]]}); return; }
      const scroll = document.querySelector("#appModal .modal-box").scrollTop;
      showBalanceExpense(window.depensesDetail.find(item => sameFinanceId(item.id,row.id)) || row,() => {
        openBalanceExpenseList(query);
        document.querySelector("#appModal .modal-box").scrollTop = scroll;
      });
    }});
  if (scope !== "budget" && !options.kind && !options.category && !options.all) {
    const planned = balanceCalendarEvents(month + "-01",monthControlsFinance(month).end,id =>
      !options.account || sameFinanceId(id,options.account)).filter(row => row.due);
    if (planned.length) {
      const details = document.createElement("details");
      details.innerHTML = '<summary>Paiements prévus</summary><ul class="finance-list"></ul>';
      renderBalanceCalendarRows(details.querySelector("ul"),planned,true);
      document.getElementById("modalContent").append(details);
    }
  }
  if (options.kind === "apple") plannerRowFinance(list,"Autres paiements carte","Écritures dont le moyen exact est inconnu.",
    [["Voir les anciennes opérations CB",() => openBalanceExpenseList({...query,kind:"CB"})]]);
}

function editBalanceExpenseFilters(options) {
  const select = (name,label,entries) => `<label>${label}<select name="${name}" class="modal-input">${entries.map(([value,text]) =>
    `<option value="${escapeFinance(value)}" ${value === (options[name] || "") ? "selected" : ""}>${escapeFinance(text)}</option>`).join("")}</select></label>`;
  financePlannerForm("Filtrer les dépenses", `
    ${select("kind","Type",[["","Toutes"],["fixe","Fixes"],["variable","Variables"],["apple","Apple Pay"],["CB","Autres paiements CB"],["unknown","À classer"]])}
    ${select("scope","Compte concerné",[["budget","Budget personnel"],["personal","Débits personnels"],["joint","Compte commun"]])}
    ${select("account","Compte",[["","Tous"],["unassigned","Sans compte"],["externe","Compte externe"],...financeAccounts().map(account => [String(account.id),account.nom])])}
    ${select("shared","Dépense",[["","Toutes"],["joint","Communes"],["personal","Personnelles"]])}
    ${select("exceptional","Budget",[["","Tout"],["yes","Exceptionnelles"],["no","Courantes"]])}
    ${select("category","Catégorie",[["","Toutes"],...getCategoriesFinance().map(name => [name,balancePlainLabel(name)])])}
    ${select("payment","Moyen de paiement",[["","Tous"],["card","Carte et Apple Pay"],["other","Autres ou non renseignés"]])}
    <label>Du <input type="date" name="from" class="modal-input" value="${options.from || ""}"></label>
    <label>Au <input type="date" name="to" class="modal-input" value="${options.to || ""}"></label>
    <label><input type="checkbox" name="all" ${options.all ? "checked" : ""}> Tout l’historique</label>
    <button type="button" class="balance-button" id="balance-reset-expense-filters">Réinitialiser</button>`, data => {
      if (data.get("from") && data.get("to") && data.get("from") > data.get("to")) throw Error("La fin précède le début.");
      setTimeout(() => openBalanceExpenseList({...Object.fromEntries(data),month:options.month,undated:options.undated}),0);
  });
  document.getElementById("balance-reset-expense-filters").onclick = () => openBalanceExpenseList({month:options.month});
}

function renderContinuityExpenses() {
  const month = balanceExpenseMonth();
  setText("balance-expense-month",balanceMonthLabel(month));
  const rows = balanceExpenseRows({month});
  const amount = subset => balanceMoney(balanceExpenseTotal(subset));
  setText("balance-expense-fixed",amount(rows.filter(row => balanceExpenseClass(row) === "fixe")));
  setText("balance-expense-variable",amount(rows.filter(row => balanceExpenseClass(row) === "variable")));
  const mix = document.getElementById("balance-expense-mix");
  mix.replaceChildren();
  if (!balanceState.masked) for (const kind of ["fixe","variable","unknown"]) {
    const cents = balanceExpenseTotal(rows.filter(row => balanceExpenseClass(row) === kind));
    if (cents <= 0) continue;
    const segment = document.createElement("span");
    segment.dataset.kind = kind;
    segment.style.flexGrow = cents;
    segment.title = ({fixe:"Fixes",variable:"Variables",unknown:"À classer"})[kind] + " · " + balanceMoney(cents);
    mix.append(segment);
  }
  setText("balance-expense-total",amount(rows));
  setText("balance-expense-common","Ma part des dépenses communes · " + amount(rows.filter(row => row.commun)));
  const summary = financeBudgetSummary(rows);
  const states = document.getElementById("balance-expense-budget-status");
  states.replaceChildren();
  for (const [label,value] of [["Déjà payé",summary.paid],["Programmé",summary.remaining],["Sans date de paiement",summary.undated]]) {
    const row = document.createElement("div");
    const term = document.createElement("dt"), amount = document.createElement("dd");
    term.textContent = label;
    amount.textContent = balanceMoney(value);
    row.append(term,amount); states.append(row);
  }
  if (summary.incomplete) states.append("Montant à confirmer");
  const historic = rows.filter(row => !financeDate(row) && !row.budgetReference);
  const historyNote = document.getElementById("balance-expense-history-note");
  historyNote.hidden = !historic.length;
  historyNote.textContent = historic.length ? "Dont historique sans jour de débit · " + amount(historic) : "";
  const undated = window.depensesDetail.some(row => !financeDate(row));
  document.getElementById("balance-expense-undated").hidden = !undated;
  renderBalanceMonthlyCategories(rows,month);
}

const balanceCategoryPalette = ["#D4B77D", "#C5F5DB", "#85AC96", "#72BDA4", "#B6A88A", "#94D1BC", "#9EBD8A"];

function renderBalanceMonthlyCategories(rows,month) {
  const overall = balanceExpenseTotal(rows);
  const groups = new Map();
  for (const row of rows) {
    const category = row.categorie || "Autre";
    if (!groups.has(category)) groups.set(category,[]);
    groups.get(category).push(row);
  }
  const categories = new Map([...groups].map(([category,expenses]) => [category,balanceExpenseTotal(expenses)]));
  const node = document.getElementById("balance-category-analysis");
  node.innerHTML = '<ul class="finance-list"></ul><button type="button" class="balance-button">Gérer les catégories</button>';
  const list = node.querySelector("ul");
  node.querySelector("button").onclick = openBalanceCategories;
  const entries = [...categories].sort((a,b) => (balanceState.masked ? 0 : b[1] - a[1]) || a[0].localeCompare(b[0]));
  if (!entries.length) plannerRowFinance(list,"Aucune dépense pour ce mois","",[]);
  for (const [category,cents] of entries) {
    const row = document.createElement("li"), button = document.createElement("button");
    button.type = "button";
    button.className = "balance-category-select balance-monthly-category";
    const share = overall > 0 ? Math.max(0,cents / overall * 100) : 0;
    button.innerHTML = `<span>${balanceIcon(financeCategoryIcon(category))}${escapeFinance(balancePlainLabel(category))}</span>
      <strong>${balanceMoney(cents)}${balanceState.masked ? "" : " · " + Math.round(share) + " %"} <span aria-hidden="true">›</span></strong>
      ${balanceState.masked ? "" : `<progress max="100" value="${Math.min(100,share)}" aria-label="Part des dépenses"></progress>`}`;
    button.onclick = () => openBalanceExpenseList({category,month});
    row.append(button);
    list.append(row);
  }

}

function balanceCategoryColor(category) {
  const saved = JSON.parse(financeStore.getItem("finance_category_icons") || "[]").find(row => row.nom === category)?.couleur;
  if (balanceCategoryPalette.includes(saved)) return saved;
  const hash = [...balanceSearchText(category)].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)) >>> 0, 0);
  return balanceCategoryPalette[hash % balanceCategoryPalette.length];
}

function renderBalanceExpenseAnalysis(categories, total, period, target = "balance-category-analysis", range = {}) {
  const node = document.getElementById(target);
  const entries = [...categories].sort((a,b) => (balanceState.masked ? 0 : b[1] - a[1]) || a[0].localeCompare(b[0]));
  const state = balanceExpenseState;
  if (!categories.has(state.category)) state.category = "";
  const visible = !balanceState.masked && total > 0;
  node.innerHTML = `<div class="balance-panel-heading"><p>${escapeFinance(period)}</p>
    <button class="balance-button" data-category-manage type="button">${balanceIcon("folder")}Catégories</button></div>
    ${visible ? '<div class="balance-category-ring"><svg viewBox="0 0 120 120" aria-hidden="true"></svg><div></div></div>' : ""}
    <ul class="finance-list"></ul><div class="balance-inline-actions"></div>`;
  node.querySelector("[data-category-manage]").onclick = openBalanceCategories;
  const setCategory = category => {
    state.category = state.category === category ? "" : category;
    renderBalanceExpenseAnalysis(categories,total,period,target,range);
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
      ${visible ? `<progress max="100" value="${Math.min(100, percent)}" aria-label="Part de la catégorie" ></progress>` : ""}`;
    button.onclick = () => setCategory(category);
    row.append(button);
    list.append(row);
  });
  if (state.category) {
    const actions = document.createElement("ul");
    actions.className = "finance-list";
    node.querySelector(".balance-inline-actions").append(actions);
    plannerRowFinance(actions, "Catégorie sélectionnée", balancePlainLabel(state.category), [
      ["Voir les transactions", () => { openBalanceExpenseList({category:state.category,...range}); }],
      ["Vue globale", () => setCategory(state.category)]]);
  }
}

function openBalanceCategories() {
  openModal("Catégories de dépenses", '<ul class="finance-list" id="balance-category-editor"></ul>');
  const list = document.getElementById("balance-category-editor");
  plannerRowFinance(list, "Catégories", "", [["Ajouter", () => editBalanceCategory()]]);
  for (const category of new Set([...getCategoriesFinance(), ...window.depensesDetail.map(row => row.categorie).filter(Boolean)])) {
    plannerRowFinance(list, balancePlainLabel(category), "", [["Modifier", () => editBalanceCategory(category)],
      ["Transactions", () => { openBalanceExpenseList({category,all:true}); }]]);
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
