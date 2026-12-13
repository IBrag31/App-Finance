"use strict";

function financeBudgetReference(row) {
  if (row.referenceBudget === true) return true;
  if (row.referenceBudget === false || !["fixe","variable"].includes(balanceExpenseClass(row)) || financeLegacyCard(row)) return false;
  return !row.compteId && !financeDate(row) && !financeExpensePeriod(row) &&
    (String(row.id || "").startsWith("finance-legacy-") || row.financeLegacyId != null);
}

function financeMonthlyBudget({month,today,expenses,schedules,accounts}) {
  const accountMap = new Map(accounts.map(row => [String(row.id),row]));
  const personal = row => row.commun || !financeJoint(accountMap.get(String(row.compteId)));
  const references = expenses.filter(financeBudgetReference);
  const referenceIds = new Set(references.map(row => String(row.id)));
  const byRule = new Map(schedules.map(rule => [String(rule.id),rule]));
  const referenceOf = row => {
    if (!row.rapprochement) return "";
    try {
      const [id] = JSON.parse(row.rapprochement);
      return String(byRule.get(String(id))?.referenceBudgetId ?? "");
    } catch { return ""; }
  };
  const actual = expenses.filter(row => !financeBudgetReference(row) && personal(row) &&
    financeExpensePeriod(row) === month && financeDate(row) <= today);
  const linked = new Map(expenses.filter(row => row.rapprochement && financeDate(row) && financeDate(row) <= today)
    .map(row => [row.rapprochement,row]));
  const history = budgetActualRows([],expenses,financeDate).filter(row => row.date <= today);
  const end = monthControlsFinance(month).end;
  const events = budgetOccurrences(schedules.filter(rule => !budgetIncome(budgetKind(rule)) && budgetKind(rule) !== "epargne"),
    month + "-01",end,history,financeLabel).filter(event => !event.excluded && (!event.schedule.financement?.cloture ||
      event.date < event.schedule.financement.cloture.date || linked.has(event.key) || budgetCreditConfirmed(event,today)));
  const represented = new Set();
  const result = [];
  const add = (row, amount, paid, flags = {}) => result.push({
    ...row, montant:amount/100, budgetPaid:paid, ...flags
  });
  const retained = new Set();
  for (const reference of references.filter(personal)) {
    const id = String(reference.id);
    // Un budget courant ne reconstitue pas les références d’un mois terminé.
    const currentPeriod = month >= (reference.referenceDepuis || today.slice(0,7));
    const rules = schedules.filter(rule => String(rule.referenceBudgetId) === id);
    const scheduled = events.filter(event => String(event.schedule.referenceBudgetId) === id &&
      personal({...event.schedule,compteId:event.compteId}));
    const paid = actual.filter(row => referenceOf(row) === id);
    if (!currentPeriod && !scheduled.length && !paid.length) continue;
    if (!scheduled.length && !paid.length && rules.some(rule => budgetKind(rule) === "credit")) continue;
    if (!scheduled.length && rules.some(rule => rule.mensualisation && rule.date.slice(0, 4) === month.slice(0, 4) &&
      (!rule.arret || month + "-01" < rule.arret)) && !paid.length) continue;
    retained.add(id);
    for (const event of scheduled) represented.add(event.key);
    const known = scheduled.filter(event => event.cents != null);
    const regular = scheduled.filter(event => !event.regularisation);
    const regularKnown = known.filter(event => !event.regularisation);
    const referenceAmount = !regular.length && !scheduled.length || regular.length && !regularKnown.length
      ? budgetCents(reference.montant) : 0;
    const gross = referenceAmount + known.reduce((sum,event) => sum + event.cents,0);
    const remaining = Math.max(0, budgetPersonal(referenceAmount,budgetExpenseShare(reference)) -
      paid.filter(row => !scheduled.some(event => event.key === row.rapprochement))
        .reduce((sum,row) => sum + budgetCents(budgetExpenseAmount(row)),0));
    const declared = known.filter(event => !linked.has(event.key) && budgetCreditConfirmed(event,today));
    const paidCents = paid.reduce((sum,row) => sum + (financeDate(row) ? budgetCents(budgetExpenseAmount(row)) : 0),0) +
      declared.reduce((sum,event) => sum + event.personal,0);
    add(reference,gross,paidCents,{
      budgetReference:true, budgetUndated:remaining, budgetUnknown:scheduled.some(event => event.cents == null),
      budgetCentsTotal:budgetPersonal(referenceAmount,budgetExpenseShare(reference)) + known.reduce((sum,event) => sum + event.personal,0),
      budgetRemaining:known.filter(event => !linked.has(event.key) && !budgetCreditConfirmed(event,today)).reduce((sum,event) => sum + event.personal,0)
    });
  }
  for (const row of actual) {
    if (retained.has(referenceOf(row)) && referenceIds.has(referenceOf(row))) continue;
    add(row,budgetCents(row.montant),financeDate(row) ? budgetCents(budgetExpenseAmount(row)) : 0,
      {budgetUndated:!financeDate(row) ? budgetCents(budgetExpenseAmount(row)) : 0,budgetRemaining:0});
  }
  for (const event of events) {
    if (represented.has(event.key) || linked.has(event.key) || !personal({...event.schedule,compteId:event.compteId})) continue;
    const row = {...event.schedule,compteId:event.compteId,type:event.nature,date:event.date,mois:month,rapprochement:event.key};
    const declared = budgetCreditConfirmed(event,today);
    add(row,event.cents ?? 0,declared ? event.personal : 0,{
      budgetEvent:event, budgetUnknown:event.cents == null, budgetCentsTotal:event.personal ?? 0,
      budgetRemaining:declared ? 0 : event.personal ?? 0, budgetUndated:0
    });
  }
  return result;
}

function balanceMonthlyBudget(month) {
  return financeMonthlyBudget({month,today:getDateAujourdhui(),expenses:financeExternal(window.depensesDetail),
    schedules:financeSchedules(),accounts:financeAccounts()});
}

function financeBudgetSummary(rows) {
  const ordinary = rows.filter(row => !financeExpenseExceptional(row));
  const sum = key => ordinary.reduce((total,row) => total + (row[key] || 0),0);
  return {paid:sum("budgetPaid"),remaining:sum("budgetRemaining"),undated:sum("budgetUndated"),
    incomplete:ordinary.some(row => row.budgetUnknown)};
}
