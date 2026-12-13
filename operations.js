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
