"use strict";

function budgetCreditDetails(schedule, expenses, today, dateOf) {
  const limits = [schedule.date, schedule.fin || schedule.date,
    ...Object.values(schedule.exceptions || {}).map(change => change.date)].sort();
  const linked = new Map(expenses.filter(row => dateOf(row) && row.rapprochement).map(row => [row.rapprochement, row]));
  const occurrences = budgetOccurrences([schedule], limits[0], limits.at(-1), [], () => "").filter(event => !event.excluded);
  const installments = occurrences.sort((a, b) => a.original.localeCompare(b.original)).map((event, index) => {
    const transaction = linked.get(event.key);
    const paid = Boolean(transaction && dateOf(transaction) <= today);
    return {...event, number: index + 1, transaction, paid, overdue: !paid && event.date < today};
  });
  const pending = installments.filter(item => !item.paid).sort((a, b) => a.date.localeCompare(b.date));
  return {
    installments, paid: installments.length - pending.length, remaining: pending.length,
    overdue: pending.filter(item => item.overdue).length, next: pending[0],
    openCents: pending.reduce((total, item) => total + item.cents, 0)
  };
}

function budgetInsights({accounts, projections, financings, events, posted}) {
  const insights = [];
  for (const account of accounts) {
    const projection = projections.get(String(account.id));
    if (!projection) continue;
    if (projection.risk) insights.push({kind: "overdraft", name: account.nom, date: projection.risk});
    if (projection.monthly?.free < 0) insights.push({kind: "budget", name: account.nom, cents: projection.monthly.free});
  }
  for (const {schedule, details} of financings) {
    if (details.overdue) insights.push({kind: "installments", name: schedule.nom, count: details.overdue});
  }
  for (const event of events) {
    if (event.nature !== "variable") continue;
    const transaction = posted.get(event.key);
    if (!transaction) continue;
    const difference = budgetCents(transaction.montant) - event.cents;
    if (difference > 0) insights.push({kind: "variance", name: event.schedule.nom, cents: difference});
  }
  return insights;
}

function showFinanceCredit(schedule) {
  const details = budgetCreditDetails(schedule, window.depensesDetail, getDateAujourdhui(), financeDate);
  openModal("Échéancier · " + schedule.nom,
    '<p id="finance-credit-summary"></p><ul id="finance-credit-installments" class="finance-list"></ul>');
  document.getElementById("finance-credit-summary").textContent =
    details.paid + " / " + details.installments.length + " rapprochée(s) · " + details.remaining + " à rapprocher";
  const list = document.getElementById("finance-credit-installments");
  for (const item of details.installments) {
    const actions = item.transaction ? [["Annuler le lien", () => linkFinanceTransaction(item.transaction, "")]]
      : [["Rapprocher", () => showFinanceReconciliation({...schedule, compteId: item.compteId}, item.date, item.original, item.cents)],
        ["Cette échéance", () => editFinanceOccurrence(item)]];
    const state = item.paid ? "Débit rapproché le " + balanceFormatDate(financeDate(item.transaction))
      : item.overdue ? "Échéance passée à vérifier" : item.transaction ? "Opération future associée" : "Prévue";
    const cents = item.transaction ? budgetCents(item.transaction.montant) : item.cents;
    plannerRowFinance(list, item.number + ". " + balanceFormatDate(item.date), euro(cents / 100) + " · " + state, actions);
  }
}

function renderFinanceCredits(schedules, accounts, expenses, today) {
  const list = document.getElementById("finance-credits");
  list.replaceChildren();
  const items = schedules.filter(schedule => budgetKind(schedule) === "credit").map(schedule =>
    ({schedule, details: budgetCreditDetails(schedule, expenses, today, financeDate)}));
  if (!items.length) plannerRowFinance(list, "Aucun financement planifié", "", []);
  for (const {schedule, details} of items) {
    const account = accounts.find(row => String(row.id) === String(schedule.compteId));
    const segments = [account?.nom, details.paid + " / " + details.installments.length + " rapprochée(s)",
      details.remaining + " à rapprocher · " + euro(details.openCents / 100), "Fin prévue " + balanceFormatDate(schedule.fin)];
    if (details.next) segments.push("Première échéance ouverte " + balanceFormatDate(details.next.date));
    plannerRowFinance(list, schedule.nom, segments.filter(Boolean).join(" · "),
      [["Échéancier", () => showFinanceCredit(schedule)], ["Modifier", () => editFinanceSchedule(schedule)]]);
  }
  return items;
}

function renderFinanceIntelligence(insights) {
  const list = document.getElementById("finance-insights");
  list.replaceChildren();
  const money = cents => euro(cents / 100);
  if (!insights.length) plannerRowFinance(list, "Aucune alerte calculée", "", []);
  for (const insight of insights) {
    const details = {
      foyer: () => insight.message,
      overdraft: () => "Risque de découvert le " + balanceFormatDate(insight.date),
      budget: () => "Budget libre du mois négatif de " + money(-insight.cents),
      installments: () => insight.count + " échéance(s) passée(s) à vérifier dans Crédits & Financements",
      variance: () => "Débit supérieur à la prévision de " + money(insight.cents)
    };
    plannerRowFinance(list, insight.name, details[insight.kind](), []);
    list.lastElementChild.dataset.insight = insight.kind;
  }
}
