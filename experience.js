"use strict";

const balanceMonthShort = month => new Intl.DateTimeFormat("fr-FR",{month:"short",timeZone:"UTC"})
  .format(new Date(month + "-01T00:00:00Z"));

function renderBalanceAnalysisSeries(id,months,amounts) {
  const panel = document.getElementById(id);
  panel.replaceChildren();
  if (!amounts.some(value => value != null)) {
    panel.textContent = "Aucun mouvement enregistré sur cette période.";
    return;
  }
  if (balanceState.masked) {
    panel.textContent = "Montants masqués.";
    return;
  }
  const graph = document.createElement("div");
  graph.className = "balance-analysis-series";
  const output = document.createElement("p");
  output.setAttribute("role","status");
  const max = Math.max(1,...amounts.map(value => Math.abs(value || 0)));
  months.forEach((month,index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.disabled = amounts[index] == null;
    button.setAttribute("aria-label",balanceMonthLabel(month) + " · " +
      (amounts[index] == null ? "aucun mouvement" : balanceMoney(amounts[index])));
    button.setAttribute("aria-pressed","false");
    const bar = document.createElement("span");
    bar.style.setProperty("--bar",Math.abs(amounts[index] || 0) / max * 100 + "%");
    bar.classList.toggle("balance-analysis-negative",amounts[index] < 0);
    const label = document.createElement("small");
    label.textContent = balanceMonthShort(month);
    button.append(bar,label);
    button.onclick = () => {
      graph.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed","false");
      button.setAttribute("aria-pressed","true");
      output.textContent = balanceMonthLabel(month) + " · " + balanceMoney(amounts[index]);
    };
    graph.append(button);
  });
  panel.append(graph,output);
  [...graph.querySelectorAll("button:not(:disabled)")].at(-1)?.click();
}

function renderBalanceAnalyses() {
  const today = getDateAujourdhui();
  const current = today.slice(0,7);
  const length = Number(document.getElementById("balance-analysis-period").value);
  const months = Array.from({length},(_,i) => planningAnalysisMonth(current, i + 1 - length));
  const household = new Set(financeAccounts().filter(financeJoint).map(account => String(account.id)));
  const expenses = financeExternal(window.depensesDetail).filter(row => {
    const date = financeDate(row);
    return date && date <= today && !financeBudgetReference(row) && (row.commun || !household.has(String(row.compteId)));
  });
  const sumMonth = (rows,monthOf,centsOf,month) => {
    const matching = rows.filter(row => monthOf(row) === month);
    return matching.length ? matching.reduce((sum,row) => sum + centsOf(row),0) : null;
  };
  const income = months.map(month => sumMonth(balancePersonalRevenues().filter(row => financeDate(row) <= today),
    row => row.moisBudget || row.mois,row => budgetCents(row.montant),month));
  const outgoings = months.map(month => sumMonth(expenses,row => financeDate(row).slice(0,7),
    row => budgetCents(budgetExpenseAmount(row)),month));
  const savings = months.map(month => sumMonth(window.epargneHistorique,row => row.mois,
    row => budgetCents(row.montant) * (row.type === "retrait" ? -1 : 1),month));
  for (const [target,series] of [["analysis-income",income],["analysis-expenses",outgoings],["analysis-savings",savings]]) {
    renderBalanceAnalysisSeries(target,months,series);
  }

  const categories = new Map();
  for (const row of expenses.filter(row => financeDate(row).slice(0,7) >= months[0])) {
    const category = row.categorie || "Autre";
    categories.set(category,(categories.get(category) || 0) + budgetCents(budgetExpenseAmount(row)));
  }
  renderBalanceExpenseAnalysis(categories,[...categories.values()].reduce((sum,value) => sum + value,0),
    balanceMonthLabel(months[0]) + " à " + balanceMonthLabel(current),"balance-category-overview",
    {from:months[0] + "-01",to:today});

  const comparison = document.getElementById("analysis-comparison");
  comparison.replaceChildren();
  const list = document.createElement("ul");
  list.className = "finance-list";
  comparison.append(list);
  for (const [index,month] of [...months.entries()].slice(-2).reverse()) {
    const labels = [income[index] == null ? "" : "Revenus " + balanceMoney(income[index]),
      outgoings[index] == null ? "" : "Dépenses " + balanceMoney(outgoings[index])].filter(Boolean);
    plannerRowFinance(list,balanceMonthLabel(month) + (month === current ? " · en cours" : ""),
      labels.join(" · ") || "Aucun mouvement enregistré",[]);
  }
}

function planningAnalysisMonth(month,offset) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0,7);
}
