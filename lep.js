"use strict";

const lepCeiling = 1000000;
const lepDivisor = 240000n;
const lepCents = amount => Math.round(Number(amount) * 100);

function lepAddDay(date, offset) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function lepShiftMonth(month, offset) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function lepNextHalf(date) {
  return Number(date.slice(8)) < 16 ? date.slice(0, 7) + "-16" : lepShiftMonth(date.slice(0, 7), 1) + "-01";
}

function lepValueDate(date, withdrawal) {
  if (!withdrawal) return lepNextHalf(date);
  return Number(date.slice(8)) <= 15 ? lepAddDay(date.slice(0, 7) + "-01", -1) : date.slice(0, 7) + "-15";
}

function lepAccrualDate(move) {
  const value = move.valueDate || lepValueDate(move.date, move.cents < 0);
  return move.cents < 0 ? lepAddDay(value, 1) : value;
}

function lepAvailableDeposit(capital) {
  return Math.max(0, lepCeiling - capital);
}

function lepValidateSettings(config) {
  if (!config || typeof config !== "object" || typeof config.banque !== "string" ||
    !Array.isArray(config.taux) || config.taux.some(rate => !rate || !validDateFinance(rate.date) ||
      !["01", "16"].includes(rate.date.slice(8)) || !Number.isInteger(rate.bps) || rate.bps < 0 || rate.bps > 10000) ||
    new Set(config.taux.map(rate => rate.date)).size !== config.taux.length) throw Error("Configuration LEP invalide");
  if (config.valeurs != null && (typeof config.valeurs !== "object" || Array.isArray(config.valeurs) ||
    Object.entries(config.valeurs).some(([id, date]) => !/^(operation|virement):.+$/.test(id) || !validDateFinance(date)))) {
    throw Error("Historique des dates de valeur invalide");
  }
  if (config.debut != null && (!validDateFinance(config.debut.date) || !config.debut.date.endsWith("-01-01") ||
    !Number.isSafeInteger(config.debut.cents) || config.debut.cents < 0)) throw Error("Capital d’ouverture LEP invalide");
}

function lepProjection({opening, reference, through, rates, moves, credited = []}) {
  const start = lepNextHalf(reference);
  const bookedCredits = credited.filter(item => item.date > reference && item.date <= through);
  const carried = bookedCredits.filter(item => String(item.year) < start.slice(0, 4))
    .map(item => ({date: item.date, cents: item.cents, applies: start}));
  const known = [...moves.filter(move => move.date > reference && move.date <= through)
    .map(move => ({...move, applies: lepAccrualDate(move)})), ...carried].sort((a, b) => a.applies.localeCompare(b.applies));
  const history = [...rates].sort((a, b) => a.date.localeCompare(b.date));
  const annualCredits = new Map(bookedCredits.filter(item => String(item.year) >= start.slice(0, 4))
    .map(item => [String(item.year), item.cents]));
  let bearing = opening;
  let capital = opening + known.reduce((sum, move) => sum + move.cents, 0);
  let moveIndex = 0, rateIndex = -1;
  let numerator = 0n, estimated = 0, missing = 0, periods = 0, total = 0;
  const years = {};
  const round = value => Number((value + lepDivisor / 2n) / lepDivisor);
  for (let cursor = start; cursor <= through;) {
    const next = lepNextHalf(cursor);
    const end = lepAddDay(next, -1);
    if (end > through) break;
    while (moveIndex < known.length && known[moveIndex].applies <= cursor) bearing += known[moveIndex++].cents;
    while (rateIndex + 1 < history.length && history[rateIndex + 1].date <= cursor) rateIndex++;
    if (rateIndex < 0) missing++;
    else {
      numerator += BigInt(Math.max(0, bearing)) * BigInt(history[rateIndex].bps);
      periods++;
    }
    const year = cursor.slice(0, 4);
    estimated = round(numerator);
    years[year] = {estimated, periods, missing, complete: periods === 24 && missing === 0};
    if (end.endsWith("-12-31")) {
      const interest = annualCredits.get(year) ?? estimated;
      capital += interest;
      bearing += interest;
      total += estimated;
      numerator = 0n;
      estimated = 0;
      missing = 0;
      periods = 0;
    }
    cursor = next;
  }
  return {start, years, capital, estimated: total + estimated,
    missing: Object.values(years).some(year => year.missing > 0),
    periods: Object.values(years).reduce((sum, year) => sum + year.periods, 0)};
}

function lepSimulate({opening, monthly, bps, start, years, withdrawals = [], goal}) {
  if (![1, 3, 5].includes(years) || !Number.isSafeInteger(opening) || opening < 0 ||
    !Number.isSafeInteger(monthly) || monthly < 0 || !Number.isInteger(bps) || bps < 0 || bps > 10000) {
    throw Error("Paramètres de simulation invalides");
  }
  const first = start.slice(0, 7) + "-01";
  const reference = lepAddDay(first, -1);
  const through = lepAddDay(lepShiftMonth(first.slice(0, 7), years * 12) + "-01", -1);
  const rates = [{date: first, bps}];
  const moves = [];
  if (withdrawals.some(row => row.date < first || row.date > through)) throw Error("Un retrait se situe hors de la simulation");
  let booked = opening, deposits = 0;
  let goalDate = goal > 0 && opening >= goal ? first : null;
  const points = [{date: reference, capital: opening}];
  for (let index = 0; index < years * 12; index++) {
    const date = lepShiftMonth(first.slice(0, 7), index) + "-01";
    const end = lepAddDay(lepShiftMonth(date.slice(0, 7), 1) + "-01", -1);
    if (index && date.endsWith("-01-01")) {
      // Les intérêts de décembre ouvrent l’année suivante et réduisent son plafond disponible.
      booked = lepProjection({opening, reference, through: lepAddDay(date, -1), rates, moves}).capital;
    }
    const deposit = Math.min(monthly, lepAvailableDeposit(booked));
    if (deposit) {
      moves.push({date, cents: deposit});
      deposits += deposit;
      booked += deposit;
    }
    for (const withdrawal of withdrawals.filter(row => row.date.slice(0, 7) === date.slice(0, 7)).sort((a,b) => a.date.localeCompare(b.date))) {
      if (!Number.isSafeInteger(withdrawal.cents) || withdrawal.cents <= 0 || withdrawal.cents > booked) throw Error("Un retrait dépasse le capital disponible");
      moves.push({date: withdrawal.date, cents: -withdrawal.cents});
      booked -= withdrawal.cents;
    }
    const projection = lepProjection({opening, reference, through: end, rates, moves});
    if (!goalDate && goal > 0 && projection.capital >= goal) goalDate = end;
    if ((index + 1) % 12 === 0) points.push({date: end, capital: projection.capital});
  }
  const result = lepProjection({opening, reference, through, rates, moves});
  return {deposits, capital: result.capital, interest: result.estimated, goalDate, points};
}
