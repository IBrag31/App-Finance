"use strict";

const budgetKinds = {
  salaire: "Salaire", revenu: "Autre revenu", fixe: "Dépense fixe",
  variable: "Dépense variable", recurrente: "Dépense récurrente", courante: "Dépense courante",
  exceptionnelle: "Dépense exceptionnelle", credit: "Échéance de crédit", epargne: "Épargne"
};
const budgetIncome = kind => kind === "salaire" || kind === "revenu";
const budgetKind = schedule => schedule.nature || "fixe";
const budgetMonth = date => date.slice(0, 7);
const budgetCents = amount => Math.round(Number(amount) * 100);

function budgetNextMonth(month) {
  const next = new Date(month + "-01T00:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString().slice(0, 7);
}

function budgetDateOffset(date, offset) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function budgetOccurrenceKey(schedule, date) {
  return JSON.stringify([String(schedule.id), date]);
}

const budgetFrequencies = {ponctuelle: "Ponctuelle", mensuelle: "Mensuelle", trimestrielle: "Trimestrielle",
  semestrielle: "Semestrielle", annuelle: "Annuelle", personnalisee: "Mois personnalisés"};
const budgetFrequency = rule => rule.frequence || (rule.mensuelle ? "mensuelle" : "ponctuelle");

function budgetOccurrenceDate(schedule, month) {
  const frequency = budgetFrequency(schedule);
  if (frequency === "ponctuelle") return schedule.date.startsWith(month) ? schedule.date : null;
  if (month < budgetMonth(schedule.date) || (schedule.fin && month > budgetMonth(schedule.fin))) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  const [firstYear, firstMonth] = schedule.date.split("-").map(Number);
  const interval = {mensuelle: 1, trimestrielle: 3, semestrielle: 6, annuelle: 12}[frequency];
  const distance = (year - firstYear) * 12 + monthNumber - firstMonth;
  if ((interval && distance % interval) || (frequency === "personnalisee" && !schedule.moisActifs?.includes(monthNumber)) ||
    schedule.moisExclus?.includes(monthNumber)) return null;
  const lastDay = new Date(month + "-01T00:00:00Z");
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  const day = schedule.jour || Number(schedule.date.slice(8));
  const date = month + "-" + String(Math.min(lastDay.getUTCDate(), day)).padStart(2, "0");
  if (date < schedule.date || (schedule.fin && date > schedule.fin)) return null;
  const rate=creditRate(schedule,date);
  return rate===null || rate===0 ? null : date;
}

function budgetScheduleHasDate(schedule, date) {
  return schedule.regularisation?.date === date || budgetOccurrenceDate(schedule, budgetMonth(date)) === date;
}

function budgetChargeStatus(event, linked, today, dateOf) {
  if (linked) return dateOf(linked) <= today ? (budgetIncome(event.nature) ? "Encaissée" : "Débitée") : "Rapprochée";
  if (event.excluded) return "Exclue";
  if (budgetCreditConfirmed(event,today)) return "Payée (déclarée)";
  if (event.cents == null) return "Montant à confirmer";
  if (event.date < today) return event.status === "confirmé" ? "En retard · Confirmée" : "En retard";
  return event.status === "confirmé" ? "Confirmée" : "À venir";
}

function budgetPersonal(cents, share) {
  return Math.round(cents * (share ?? 100) / 100);
}

const budgetExpenseShare = row => row.quotePart ?? (row.commun ? 50 : 100);

function budgetExpenseAmount(row) {
  return budgetPersonal(budgetCents(Number(row.montant) || 0), budgetExpenseShare(row)) / 100;
}

function budgetMedian(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function budgetEstimate(schedule, date, actual, label) {
  const target = budgetMonth(date);
  const matching = new Map();
  const linkedId = "[" + JSON.stringify(String(schedule.id)) + ",";
  const nominal = label(schedule.nom);
  for (const entry of actual) {
    if (entry.income || entry.cents <= 0 || !entry.date || budgetMonth(entry.date) >= target ||
      String(entry.account) !== String(schedule.compteId)) continue;
    const linked = entry.link && entry.link.startsWith(linkedId);
    if (!linked && (!nominal || label(entry.name) !== nominal)) continue;
    const month = budgetMonth(entry.date);
    matching.set(month, (matching.get(month) || 0) + entry.cents);
  }
  const months = [...matching].sort(([a], [b]) => b.localeCompare(a));
  const seasonal = months.filter(([month]) => month.slice(5) === target.slice(5)).slice(0, 3);
  const sample = seasonal.length ? seasonal : months.slice(0, 6);
  return sample.length ? budgetMedian(sample.map(([, cents]) => cents)) : budgetCents(schedule.montant);
}

function budgetOccurrenceAccount(schedule, date) {
  const effective = Object.keys(schedule.affectations || {}).sort().findLast(day => day <= date);
  return effective ? schedule.affectations[effective] : schedule.compteId;
}

function budgetOccurrences(schedules, from, to, history, label) {
  const events = [];
  for (const schedule of schedules) {
    const start = [budgetMonth(from), budgetMonth(schedule.date)].sort().at(-1);
    const stop = [budgetMonth(to), schedule.fin ? budgetMonth(schedule.fin) : budgetMonth(to)].sort()[0];
    const originals = new Set();
    if (budgetFrequency(schedule) !== "ponctuelle") {
      for (let month = start; month <= stop; month = budgetNextMonth(month)) {
        const date = budgetOccurrenceDate(schedule, month);
        if (date) originals.add(date);
        if (month === stop) break;
      }
    } else {
      originals.add(schedule.date);
    }
    if (schedule.regularisation) originals.add(schedule.regularisation.date);
    // Une échéance déplacée peut entrer dans la période depuis un autre mois.
    for (const original of Object.keys(schedule.exceptions || {})) {
      if (budgetScheduleHasDate(schedule, original)) originals.add(original);
    }
    const revisions = Object.keys(schedule.revisions || {}).sort();
    for (const original of originals) {
      const override = schedule.exceptions?.[original];
      const date = override?.date || original;
      if (date < from || date > to || schedule.arret && date >= schedule.arret) continue;
      const nature = budgetKind(schedule);
      const compteId = budgetOccurrenceAccount(schedule, date);
      const adjustment = schedule.regularisation?.date === original ? schedule.regularisation : null;
      const revision = schedule.revisions?.[revisions.findLast(date => date <= original)];
      const confirmed = override?.confirmee ?? (adjustment ? adjustment.confirmee : revision?.confirmee ?? schedule.confirmee);
      const adjustmentAmount = override ? override.montant : adjustment?.montant;
      const cents = adjustment ? (adjustmentAmount == null ? null : budgetCents(adjustmentAmount))
        : override?.montant != null ? budgetCents(override.montant)
        : schedule.financement?.derniere != null && original === schedule.fin ? budgetCents(schedule.financement.derniere)
        : creditRate(schedule,original) ?? (revision ? budgetCents(revision.montant)
        : !confirmed && schedule.estimation === "historique"
          ? budgetEstimate({...schedule, compteId}, date, history, label) : budgetCents(schedule.montant));
      events.push({schedule, compteId, original, date, nature, cents, key: budgetOccurrenceKey(schedule, original),
        regularisation: Boolean(adjustment), personal: cents == null ? null : budgetPersonal(cents, schedule.quotePart), excluded: Boolean(override?.exclue),
        status: confirmed ? "confirmé" : "estimé"});
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

function budgetActualRows(credits, expenses, dateOf) {
  return [[credits, true], [expenses, false]].flatMap(([rows, income]) => rows.filter(row => income || row.referenceBudget !== true).map(row => {
    const cents = budgetCents(row.montant);
    return {row, date: dateOf(row), cents, name: row.nom, income, account: row.compteId, link: row.rapprochement,
      personal: budgetPersonal(cents, income ? 100 : budgetExpenseShare(row))};
  }).filter(entry => entry.date && Number.isSafeInteger(entry.cents)));
}

function budgetForecast({account, schedules, credits, expenses, goals = [], asOf, through, dateOf, label, scenario, ledger = []}) {
  if (account.solde == null || through < account.date) return null;
  const belongs = id => String(id) === String(account.id);
  const current = asOf < through ? asOf : through;
  const allActual = budgetActualRows(credits, expenses, dateOf);
  const actual = allActual.filter(entry => belongs(entry.account));
  const linked = new Map();
  for (const entry of allActual) {
    if (entry.link && entry.date <= through && !linked.has(entry.link)) linked.set(entry.link, entry);
  }
  const rules = schedules.filter(schedule => belongs(schedule.compteId) || Object.values(schedule.affectations || {}).some(belongs));
  const occurrences = budgetOccurrences(rules, account.date, through, actual.filter(entry => entry.date <= current), label)
    .filter(event => belongs(event.compteId) || belongs(linked.get(event.key)?.account));
  const occurrenceKinds = new Map(occurrences.map(event => [event.key, event.nature]));
  const opening = budgetCents(account.solde);
  let balance = opening, real = current >= account.date ? opening : null;
  let personalBalance = opening;
  const flows = [];
  const unknown = [];
  const goalRemaining = new Map(goals.map(goal => [String(goal.id), Math.max(0, budgetCents(goal.cible) - budgetCents(goal.montant || 0))]));
  for (const entry of actual) {
    if (entry.date <= account.date || entry.date > through) continue;
    const sign = entry.income ? 1 : -1;
    flows.push({row:entry.row,name:entry.name,income:entry.income,date: entry.date, cents: sign * entry.cents, personal: sign * entry.personal,
      settled: entry.date <= current, kind: occurrenceKinds.get(entry.link) || entry.row.type});
    if (entry.date <= current) real += sign * entry.cents;
  }
  for (const event of occurrences) {
    if (event.excluded || event.date <= account.date || budgetCreditConfirmed(event,current) ||
      event.schedule.financement?.cloture?.date <= current) continue;
    const match = linked.get(event.key);
    if (match && match.income === budgetIncome(event.nature)) continue;
    if (event.cents == null) { unknown.push(event); continue; }
    const sign = budgetIncome(event.nature) ? 1 : -1;
    let cents = event.cents;
    if (event.nature === "epargne" && event.schedule.objectifId) {
      const id = String(event.schedule.objectifId);
      const remaining = goalRemaining.get(id);
      if (remaining !== undefined) {
        cents = Math.min(cents, remaining);
        goalRemaining.set(id, remaining - cents);
      }
    }
    const date = event.date < current ? current : event.date;
    flows.push({event,name:event.schedule.nom,date, cents: sign * cents, personal: sign * budgetPersonal(cents, event.schedule.quotePart), kind: event.nature});
  }
  for (const entry of ledger) {
    if (!belongs(entry.account) || entry.date > through || ((entry.settled || entry.participation) && entry.date <= account.date)) continue;
    const settled = entry.settled && entry.date <= current;
    const date = settled ? entry.date : [entry.date, account.date, current].sort().at(-1);
    flows.push({entry,name:entry.name,date, cents: entry.cents, personal: entry.cents, internal: true, participation: entry.participation, destination: entry.destination, settled});
    if (settled) real += entry.cents;
  }
  if (scenario && scenario.date > account.date && scenario.date <= through) {
    const cents = budgetCents(scenario.montant);
    flows.push({date: scenario.date < current ? current : scenario.date, cents: -cents, personal: -cents});
  }
  const days = new Map();
  for (const flow of flows) {
    const day = days.get(flow.date) || {cents: 0, personal: 0};
    day.cents += flow.cents;
    day.personal += flow.personal;
    days.set(flow.date, day);
  }
  const limit = -budgetCents(account.decouvert || 0);
  let overdraft = current <= account.date && opening < limit ? account.date : null;
  const timeline = [];
  for (const [date, day] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    if (!overdraft && date > current && balance < limit) overdraft = current;
    balance += day.cents;
    personalBalance += day.personal;
    timeline.push({date, cents: balance});
    if (!overdraft && date >= current && balance < limit) overdraft = date;
  }
  if (!overdraft && balance < limit) overdraft = current;
  return {real, forecast: balance, free: personalBalance,
    overdraft, occurrences, linked, opening, timeline, incomplete: unknown.length > 0, unknown,
    minimum: budgetMinimumBalance(opening, timeline, current < account.date ? account.date : current), flows};
}

function budgetMinimumBalance(opening, timeline, start) {
  let balance = opening;
  let minimum = Infinity;
  for (const point of timeline) {
    if (point.date > start && minimum === Infinity) minimum = balance;
    balance = point.cents;
    if (point.date >= start) minimum = Math.min(minimum, balance);
  }
  return Math.min(minimum, balance);
}

function budgetSalaryCycle(schedules, accountId, day, credits, dateOf) {
  const salaries = schedules.filter(schedule => budgetKind(schedule) === "salaire" && String(schedule.compteId) === String(accountId));
  const [year, month] = budgetMonth(day).split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 13, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(year, month + 12, 0)).toISOString().slice(0, 10);
  const dates = budgetOccurrences(salaries, start, end, [], () => "").filter(event => !event.excluded).map(event => {
    const posted = credits.find(row => row.rapprochement === event.key && String(row.compteId) === String(accountId));
    return (posted && dateOf(posted)) || event.date;
  });
  if (!salaries.length) {
    for (const row of credits) {
      if (String(row.compteId) === String(accountId) && /^salaire\b/i.test(String(row.nom || "").trim()) && dateOf(row)) dates.push(dateOf(row));
    }
  }
  dates.sort();
  const previous = dates.filter(date => date <= day).at(-1);
  const next = dates.find(date => date > day);
  return previous && next ? {start: previous, end: budgetDateOffset(next, -1), next} : null;
}

function budgetReadTempo(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !validDateFinance(data.date) ||
    typeof data.montant !== "number" || !Number.isFinite(data.montant) ||
    data.montant <= 0 || data.montant > Number.MAX_SAFE_INTEGER / 100) throw Error("Fichier EDF Tempo invalide");
  return {date: data.date, montant: data.montant};
}

function validateBudgetSchedule(schedule) {
  validateFinanceCredit(schedule);
  if (schedule.arret != null && !validDateFinance(schedule.arret)) throw Error("Date d’arrêt invalide.");
  if (schedule.nature != null && !Object.hasOwn(budgetKinds, schedule.nature)) throw Error("Type d’échéance invalide");
  if (schedule.fin && (!validDateFinance(schedule.fin) || schedule.fin < schedule.date)) throw Error("Date de fin invalide");
  if (schedule.regularisation != null || schedule.mensualisation) {
    const adjustment = schedule.regularisation;
    if (!adjustment || !validDateFinance(adjustment.date) || !schedule.fin ||
      budgetFrequency(schedule) !== "mensuelle" || schedule.fin >= adjustment.date ||
      schedule.date.slice(0, 4) !== adjustment.date.slice(0, 4) ||
      !["fixe", "variable", "courante", "exceptionnelle"].includes(budgetKind(schedule)) ||
      (adjustment.montant !== null && (!finiteFinance(adjustment.montant) || adjustment.montant <= 0)) ||
      typeof adjustment.confirmee !== "boolean" || (adjustment.montant === null && adjustment.confirmee)) {
      throw Error("Indiquez les dates de la mensualisation et une régularisation ultérieure dans la même année.");
    }
  }
  if (schedule.nature === "credit" && !schedule.fin) throw Error("Indiquez la date de fin du crédit");
  if (schedule.quotePart != null && (typeof schedule.quotePart !== "number" || !Number.isFinite(schedule.quotePart) ||
    schedule.quotePart < 0 || schedule.quotePart > 100)) throw Error("Quote-part invalide");
  if (schedule.objectifId != null && typeof schedule.objectifId !== "string") throw Error("Objectif invalide");
  if (schedule.estimation != null && !["historique", "manuel"].includes(schedule.estimation)) throw Error("Mode d’estimation invalide");
  if (schedule.confirmee != null && typeof schedule.confirmee !== "boolean") throw Error("Statut d’échéance invalide");
  if (schedule.frequence != null && !Object.hasOwn(budgetFrequencies, schedule.frequence)) throw Error("Fréquence invalide");
  if (schedule.jour != null && (!Number.isInteger(schedule.jour) || schedule.jour < 1 || schedule.jour > 31)) throw Error("Jour invalide");
  for (const months of [schedule.moisActifs, schedule.moisExclus]) {
    if (months != null && (!Array.isArray(months) || months.some(month => !Number.isInteger(month) || month < 1 || month > 12))) {
      throw Error("Mois de prélèvement invalides");
    }
  }
  if (schedule.frequence === "personnalisee" && !schedule.moisActifs?.some(month => !schedule.moisExclus?.includes(month))) {
    throw Error("Sélectionnez au moins un mois actif");
  }
  if (schedule.revisions != null) {
    if (typeof schedule.revisions !== "object" || Array.isArray(schedule.revisions)) throw Error("Révisions invalides");
    for (const [day, rate] of Object.entries(schedule.revisions)) {
      if (!validDateFinance(day) || !rate || !finiteFinance(rate.montant) || Number(rate.montant) <= 0 ||
        typeof rate.confirmee !== "boolean") throw Error("Révision de montant invalide");
    }
  }
  if (schedule.affectations != null && (typeof schedule.affectations !== "object" || Array.isArray(schedule.affectations) ||
    Object.entries(schedule.affectations).some(([date, id]) => !validDateFinance(date) || typeof id !== "string" || !id))) {
    throw Error("Affectation d’échéance invalide.");
  }
  if (schedule.exceptions == null) return;
  if (typeof schedule.exceptions !== "object" || Array.isArray(schedule.exceptions)) throw Error("Exceptions invalides");
  for (const [original, override] of Object.entries(schedule.exceptions)) {
    if (!validDateFinance(original) || !budgetScheduleHasDate(schedule, original) || !override || typeof override !== "object" ||
      !validDateFinance(override.date) || (!(schedule.regularisation?.date === original && override.montant === null && !override.confirmee) &&
      (!finiteFinance(override.montant) || Number(override.montant) <= 0)) ||
      typeof override.confirmee !== "boolean" || (override.exclue != null && typeof override.exclue !== "boolean")) throw Error("Exception invalide");
  }
}
