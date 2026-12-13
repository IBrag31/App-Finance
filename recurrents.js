"use strict";

const balanceRecurringExpenses = () => financeSchedules().filter(rule =>
  !budgetIncome(budgetKind(rule)) && budgetFrequency(rule) !== "ponctuelle");

function balanceRecurringEnded(rule, date = getDateAujourdhui()) {
  const last = rule.regularisation?.date || rule.fin;
  return Boolean(rule.arret && rule.arret <= date || last && last < date);
}

function balanceRecurringOccurrences(rule, month = getMoisBudget()) {
  const today = getDateAujourdhui();
  const through = monthControlsFinance(month).end;
  const history = budgetActualRows([], financeExternal(window.depensesDetail), financeDate);
  const links = new Set(history.map(row => row.link).filter(Boolean));
  const occurrences = (from, to) => budgetOccurrences([rule], from, to, history, financeLabel);
  return {
    selected: occurrences(month + "-01",through)[0],
    next: occurrences(today,budgetDateOffset(today,740)).find(event => !event.excluded && !budgetCreditConfirmed(event,today) && !links.has(event.key))
  };
}

function renderBalanceRecurringExpenses() {
  const list = document.getElementById("balance-recurring-preview");
  if (!list) return;
  drawBalanceRecurringExpenses(list,balanceRecurringExpenses().filter(rule => !balanceRecurringEnded(rule)).slice(0,4));
}

function drawBalanceRecurringExpenses(list,rules) {
  list.replaceChildren();
  if (!rules.length) plannerRowFinance(list,"Aucun prélèvement dans cette sélection","",[]);
  for (const rule of rules) {
    const {selected,next} = balanceRecurringOccurrences(rule);
    balanceOperationRow(list,{title:rule.nom,amount:next ? next.cents == null ? null : next.cents / 100 : rule.montant, date:next?.date,
      icon:rule.icone || financeCategoryIcon(rule.categorie), shared:rule.commun || rule.quotePart < 100,
      detail:budgetFrequencies[budgetFrequency(rule)],
      state:balanceRecurringEnded(rule) ? "Terminée" : selected?.excluded ? "Exclue ce mois-ci" : next && next.cents == null ? "Montant à confirmer" : "",
      open:() => showBalanceRecurringExpense(rule)});
  }
}

function openBalanceRecurringExpenses() {
  openModal("Paiements réguliers",`<label>État <select class="modal-input" id="balance-recurring-status">
    <option value="active">Actives ou à venir</option><option value="ended">Terminées</option><option value="all">Toutes</option></select></label>
    <label>Compte <select class="modal-input" id="balance-recurring-account">${accountOptionsFinance("",true).replace("Sans compte","Tous les comptes")}</select></label>
    <label>Catégorie <select class="modal-input" id="balance-recurring-category"><option value="">Toutes</option>${getCategoriesFinance().map(name =>
      `<option value="${escapeFinance(name)}">${escapeFinance(balancePlainLabel(name))}</option>`).join("")}</select></label>
    <ul class="finance-list" id="balance-recurring-list"></ul>`);
  const status = document.getElementById("balance-recurring-status"), account = document.getElementById("balance-recurring-account");
  const category = document.getElementById("balance-recurring-category");
  const render = () => drawBalanceRecurringExpenses(document.getElementById("balance-recurring-list"),
    balanceRecurringExpenses().filter(rule => (status.value === "all" || balanceRecurringEnded(rule) === (status.value === "ended")) &&
      (!account.value || sameFinanceId(budgetOccurrenceAccount(rule,getDateAujourdhui()),account.value)) &&
      (!category.value || rule.categorie === category.value)));
  status.onchange = account.onchange = category.onchange = render;
  render();
}

function showBalanceRecurringExpense(rule) {
  const month = balanceExpenseState.month || getMoisBudget();
  const {selected,next} = balanceRecurringOccurrences(rule,month);
  const account = financeAccounts().find(row => sameFinanceId(row.id,(next || selected)?.compteId ?? rule.compteId));
  openModal(rule.nom,'<ul class="finance-list" id="balance-recurring-detail"></ul>');
  const list = document.getElementById("balance-recurring-detail");
  plannerRowFinance(list,"Montant habituel",euro(rule.montant),[]);
  plannerRowFinance(list,"Compte et fréquence",[account?.nom || (rule.compteId === "externe" ? "Compte externe" : "Compte non renseigné"),
    budgetFrequencies[budgetFrequency(rule)],balancePlainLabel(rule.categorie)].filter(Boolean).join(" · "),[]);
  if (rule.commun || rule.quotePart < 100) plannerRowFinance(list,"Ma part",euro(budgetPersonal(budgetCents(rule.montant),rule.quotePart)/100),[]);
  plannerRowFinance(list,"Prochain paiement",next ? balanceFormatDate(next.date) + " · " + balanceCalendarAmount(next) : "Aucun sur la période consultée",[]);
  const selectedIsPaid = selected && window.depensesDetail.some(row => row.rapprochement === selected.key);
  if (selected) plannerRowFinance(list,balanceMonthLabel(month),selectedIsPaid ? "Paiement associé" :
    selected.excluded ? "Exclue ce mois-ci" : balanceFormatDate(selected.date) + " · " + balanceCalendarAmount(selected),
    selectedIsPaid ? [] : selected.excluded ? [["Rétablir",() => toggleFinanceOccurrence(selected)]] :
      [["Modifier ce mois-ci",() => editFinanceOccurrence(selected)],["Ignorer ce mois-ci",() => toggleFinanceOccurrence(selected)]]);
  const actions = [
    ["Modifier la dépense",() => editFinanceSchedule(rule)],
    ["Voir les anciens paiements",() => showBalanceRecurringPayments(rule)]
  ];
  if (next && !next.regularisation) actions.splice(1,0,["Modifier les prochains montants",() => editBalanceRecurringFuture(next)]);
  if (!balanceRecurringEnded(rule)) actions.push(["Arrêter les prochains paiements",() => stopBalanceRecurringExpense(rule)]);
  plannerRowFinance(list,"Actions","",actions);
}

function editBalanceRecurringFuture(event) {
  financePlannerForm("Modifier les prochains montants",`<p>À partir du ${balanceFormatDate(event.date)}. Les paiements déjà enregistrés sont conservés.</p>
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step=".01" min=".01" required value="${event.cents/100}"></label>
    <label><input type="checkbox" name="confirmee" ${event.status === "confirmé" ? "checked" : ""}> Montant confirmé</label>`,
  data => saveFinanceOccurrence(event,{date:event.date,montant:Number(data.get("montant")),confirmee:data.has("confirmee")},true));
}

function showBalanceRecurringPayments(rule) {
  openModal("Historique · " + rule.nom,'<ul class="finance-list" id="balance-recurring-payments"></ul>');
  const list = document.getElementById("balance-recurring-payments");
  const rows = window.depensesDetail.filter(row => hasScheduleFinance(row,rule))
    .sort((a,b) => financeDate(b).localeCompare(financeDate(a)));
  if (!rows.length) plannerRowFinance(list,"Aucun ancien paiement associé","",[]);
  for (const row of rows) balanceOperationRow(list,{title:row.nom,date:financeDate(row),amount:row.montant,
    icon:financeCategoryIcon(row.categorie),shared:row.commun,open:() => showBalanceExpense(row)});
  plannerRowFinance(list,"Prélèvement","",[["Retour",() => showBalanceRecurringExpense(rule)]]);
}

function stopBalanceRecurringExpense(rule, onSaved) {
  const today = getDateAujourdhui();
  financePlannerForm("Arrêter les prochains paiements",`<p>Les paiements et réglages historiques sont conservés.</p>
    <label>Arrêter à partir du <input name="date" class="modal-input" type="date" min="${today}" value="${today}" required></label>
    <label><input name="confirmed" type="checkbox" required> Confirmer l’arrêt des futurs prélèvements</label>`, async data => {
    const date = data.get("date");
    if (!data.has("confirmed") || !validDateFinance(date) || date < today) throw Error("Confirmez une date d’arrêt à partir d’aujourd’hui.");
    const rules = financeSchedules();
    const current = rules.find(row => row.id === rule.id);
    if (!current) throw Error("Le prélèvement a changé.");
    await financeStore.write({finance_echeances:JSON.stringify(rules.map(row => row === current ? {...row,arret:date} : row))});
    return onSaved;
  });
}
