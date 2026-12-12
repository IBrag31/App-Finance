"use strict";

const financeAccountRoles = {courant: "Compte courant", salaire: "Courant · salaire et charges",
  variable: "Courant · dépenses variables", epargne: "Compte d’épargne"};
const financeTransfers = () => JSON.parse(financeStore.getItem("finance_virements") || "[]");
const financeStatements = () => JSON.parse(financeStore.getItem("finance_rapprochements") || "[]");
const sameFinanceId = (a, b) => String(a) === String(b);

const balanceCurrentAccount = account => account.usage !== "epargne";

function balanceProjectionDays(projections, today, horizon) {
  if (!projections.length) return [];
  const cursor = projections.map(item => ({index: 0, balance: item.opening}));
  return Array.from({length: horizon + 1}, (_, day) => {
    const date = budgetDateOffset(today, day);
    const cents = projections.reduce((sum, item, accountIndex) => {
      if (!day) return sum + item.real;
      const position = cursor[accountIndex];
      while (item.timeline[position.index]?.date <= date) {
        position.balance = item.timeline[position.index++].cents;
      }
      return sum + position.balance;
    }, 0);
    return {date, cents};
  });
}

function balanceWealth(accounts, cash) {
  let current = 0, savings = 0;
  for (const {usage, cents} of accounts) {
    if (balanceCurrentAccount({usage})) current += cents;
    else savings += cents;
  }
  return {current, savings, cash, wealth: current + savings + cash};
}

function validateFinanceTransfer(row) {
  if (typeof row.source !== "string" || !row.source || typeof row.destination !== "string" ||
    !row.destination || row.source === row.destination || !finiteFinance(row.montant) ||
    budgetCents(row.montant) <= 0 || !validDateFinance(row.debit) || !validDateFinance(row.credit) ||
    row.debit > row.credit || typeof row.debite !== "boolean" || typeof row.credite !== "boolean" ||
    (row.credite && !row.debite)) throw Error("Virement interne invalide");
  for (const [field, confirmed] of [["debitId", row.debite], ["creditId", row.credite]]) {
    if (row[field] != null && (typeof row[field] !== "string" || !row[field] || !confirmed)) {
      throw Error("Lien de virement invalide");
    }
  }
}

function validateFinanceStatement(row) {
  if (typeof row.compteId !== "string" || !row.compteId || !validDateFinance(row.date) ||
    !Number.isSafeInteger(row.calcule) || !Number.isSafeInteger(row.constate) ||
    !Number.isSafeInteger(row.constate - row.calcule) || typeof row.ajuste !== "boolean") {
    throw Error("Rapprochement de solde invalide");
  }
}

let financeTransferCache;
let financeTransferIds;

function isFinanceInternal(row) {
  const snapshot = financeStore.getItem("finance_virements");
  if (snapshot !== financeTransferCache || !financeTransferIds) {
    financeTransferCache = snapshot;
    financeTransferIds = new Set(financeTransfers().flatMap(transfer => [transfer.debitId, transfer.creditId]).filter(Boolean));
  }
  return row.id != null && financeTransferIds.has(String(row.id));
}

function financeExternal(rows) {
  return rows.filter(row => !isFinanceInternal(row));
}

function financeTransferLegs(transfers) {
  return transfers.flatMap(row => {
    const cents = budgetCents(row.montant);
    return [
      {id: row.id, participation: Boolean(row.participationKey || row.participantId), destination: row.destination, account: row.source, date: row.debit, cents: -cents, settled: row.debite, name: row.nom},
      {id: row.id, participation: Boolean(row.participationKey || row.participantId), destination: row.destination, account: row.destination, date: row.credit, cents, settled: row.credite, name: row.nom}
    ];
  });
}

function financeLedger(transfers = financeTransfers(), statements = financeStatements()) {
  return [...financeTransferLegs(transfers), ...statements.filter(row => row.ajuste).map(row => ({
    id: row.id, account: row.compteId, date: row.date, cents: row.constate - row.calcule, settled: true,
    name: "Ajustement de solde"
  }))];
}

function financeBankReconciliation(account, date, observed, data) {
  const projection = budgetForecast({...data, account, asOf: date, through: date});
  if (!projection || projection.real == null) throw Error("La date précède le solde de référence.");
  return {compteId: String(account.id), date, calcule: projection.real, constate: observed};
}

function financeSalarySplit({salary, variable, savings, today, data, transfers, variableTarget, savingsTarget, reserve}) {
  const cycle = budgetSalaryCycle(data.schedules, salary.id, today, data.credits, data.dateOf);
  if (!cycle) throw Error("Configurez un salaire et le prochain versement dans le calendrier.");
  const linkedSalaryKeys = new Set(budgetOccurrences(data.schedules.filter(rule =>
    budgetKind(rule) === "salaire" && sameFinanceId(rule.compteId, salary.id)),
  budgetDateOffset(cycle.start, -45), budgetDateOffset(cycle.start, 45), [], data.label).map(event => event.key));
  const received = data.credits.filter(row => sameFinanceId(row.compteId, salary.id) && data.dateOf(row) === cycle.start &&
    (linkedSalaryKeys.has(row.rapprochement) || /^salaire\b/i.test(String(row.nom || "").trim())))
    .reduce((sum, row) => sum + budgetCents(row.montant), 0);
  const ledgers = extra => [...data.ledger, ...financeTransferLegs(extra)];
  const project = (account, extra = []) => budgetForecast({...data, account, asOf: today, through: cycle.end, ledger: [...ledgers(extra), ...(data.contributions?.(account.date, cycle.end) || [])]});
  const base = project(salary), available = project(variable), savingsBase = project(savings);
  if ([base, available, savingsBase].some(value => value?.real == null)) throw Error("Renseignez un solde de référence actuel pour chaque compte.");
  const priorSavings = transfers.filter(row => sameFinanceId(row.source, salary.id) &&
    sameFinanceId(row.destination, savings.id) && row.debit >= cycle.start && row.debit <= cycle.end)
    .reduce((sum, row) => sum + budgetCents(row.montant), 0);
  const planned = (destination, cents) => ({nom: "Répartition du salaire", source: String(salary.id),
    destination: String(destination.id), montant: cents / 100, debit: today, credit: today, debite: false, credite: false});
  const savingsAmount = Math.max(0, savingsTarget - priorSavings);
  const proposed = savingsAmount ? [planned(savings, savingsAmount)] : [];
  const afterSavings = project(salary, proposed);
  const max = Math.max(0, afterSavings.minimum - reserve);
  const incomingVariable = available.flows.filter(flow => flow.internal && !flow.settled && flow.cents > 0 && flow.date >= today)
    .reduce((sum, flow) => sum + flow.cents, 0);
  const variableSpend = available.flows.filter(flow => !flow.settled && !flow.internal && flow.cents < 0)
    .reduce((sum, flow) => sum - flow.cents, 0);
  const need = Math.max(0, variableTarget - available.real - incomingVariable, -available.minimum);
  const amount = Math.min(max, need);
  if (amount) proposed.push(planned(variable, amount));
  const minimums = [salary, variable, savings].map(account => {
    const projection = project(account, proposed);
    const from = account.date > cycle.start ? account.date : cycle.start;
    return {account, cents: projection.minimum, from,
      cycleCents: budgetMinimumBalance(projection.opening, projection.timeline, from)};
  });
  const charges = base.flows.filter(flow => !flow.settled && flow.date >= today && flow.cents < 0 &&
    ["fixe", "recurrente", "credit"].includes(flow.kind)).reduce((sum, flow) => sum - flow.cents, 0);
  const participation = base.flows.filter(flow => (flow.participation || data.jointIds?.includes(flow.destination)) && !flow.settled && flow.cents < 0)
    .reduce((sum, flow) => sum - flow.cents, 0);
  return {cycle, received, charges, participation, available: available.real, variableSpend, need, savingsAmount, reserve, max, amount, proposed, minimums,
    safe: minimums[0].cents >= reserve && minimums.slice(1).every(row => row.cents >= 0)};
}
