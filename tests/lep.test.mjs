import {readFileSync} from "node:fs";
import {createContext, runInContext} from "node:vm";
import assert from "node:assert/strict";
import {test} from "node:test";

const context = createContext();
runInContext(readFileSync(new URL("../lep.js", import.meta.url), "utf8"), context);
const {lepValueDate, lepAccrualDate, lepProjection, lepAvailableDeposit, lepSimulate} =
  runInContext("({lepValueDate, lepAccrualDate, lepProjection, lepAvailableDeposit, lepSimulate})", context);
const examples = {reference: "2025-12-31", through: "2026-12-31", rates: [{date: "2026-01-01", bps: 250}], moves: []};
const year = fields => lepProjection({...examples, opening: 100000, ...fields});

test("capital constant, plafond et capitalisation annuelle exacte", () => {
  const small = year({});
  assert.equal(small.estimated, 2500);
  assert.equal(small.capital, 102500);
  assert.equal(small.years[2026].periods, 24);
  assert.equal(small.years[2026].complete, true);
  const ceiling = year({opening: 1000000});
  assert.equal(ceiling.estimated, 25000);
  assert.equal(ceiling.capital, 1025000);
  assert.equal(lepAvailableDeposit(ceiling.capital), 0);
});

test("dates de valeur des versements et retraits, y compris au changement d’année", () => {
  assert.equal(lepValueDate("2026-01-15", false), "2026-01-16");
  assert.equal(lepValueDate("2026-01-16", false), "2026-02-01");
  assert.equal(lepValueDate("2026-01-15", true), "2025-12-31");
  assert.equal(lepValueDate("2026-01-16", true), "2026-01-15");
  assert.equal(lepValueDate("2028-03-01", true), "2028-02-29");
  assert.equal(lepAccrualDate({date: "2026-02-15", cents: 10000, valueDate: "2026-03-01"}), "2026-03-01");
  assert.equal(year({opening: 0, moves: [{date: "2026-01-15", cents: 100000}]}).estimated, 2396);
  assert.equal(year({opening: 0, moves: [{date: "2026-01-16", cents: 100000}]}).estimated, 2292);
  assert.equal(year({moves: [{date: "2026-01-15", cents: -100000}]}).estimated, 0);
  assert.equal(year({moves: [{date: "2026-01-16", cents: -100000}]}).estimated, 104);
});

test("variation du taux et poursuite sur le capital de l’année précédente", () => {
  const result = year({rates: [{date: "2026-01-01", bps: 250}, {date: "2026-07-01", bps: 200}],
    through: "2027-12-31"});
  assert.equal(result.years[2026].estimated, 2250);
  assert.equal(result.years[2027].estimated, 2045);
  assert.equal(result.capital, 104295);
});

test("données incomplètes et taux sans application rétroactive", () => {
  const result = year({reference: "2026-04-04", rates: [{date: "2026-07-01", bps: 250}],
    moves: [{date: "2026-04-03", cents: 50000}]});
  assert.equal(result.start, "2026-04-16");
  assert.equal(result.years[2026].complete, false);
  assert.equal(result.missing, true);
  assert.equal(result.estimated, 1250);
  assert.equal(result.capital, 101250);
});

test("intérêts bancaires constatés et estimés distincts sans double crédit", () => {
  const recorded = [{year: 2026, date: "2026-12-31", cents: 2400}];
  const result = year({through: "2027-12-31", credited: recorded});
  assert.equal(result.years[2026].estimated, 2500);
  assert.equal(result.years[2027].estimated, 2560);
  assert.equal(result.capital, 104960);
  const prior = year({reference: "2026-12-31", through: "2027-12-31",
    credited: [{year: 2026, date: "2027-01-04", cents: 2400}]});
  assert.equal(prior.estimated, 2560);
  assert.equal(prior.capital, 104960);
});

test("simulation sur cinq ans, plafond, retraits et objectif", () => {
  const config = {opening: 990000, monthly: 5000, bps: 250, start: "2026-01-01", years: 5, goal: 1000000};
  const result = lepSimulate(config);
  assert.equal(result.deposits, 10000);
  assert.ok(result.capital > 1000000 && result.interest > 0);
  assert.equal(result.goalDate, "2026-02-28");
  assert.equal(result.points.length, 6);
  const reduced = lepSimulate({...config, withdrawals: [{date: "2027-06-12", cents: 100000}]});
  assert.ok(reduced.deposits > result.deposits);
  assert.throws(() => lepSimulate({...config, withdrawals: [{date: "2027-06-12", cents: 5000000}]}), /dépasse/);
});

test("l’estimation glissante inclut des intérêts encore hors du capital", () => {
  const basis = {...examples, opening:100000};
  const known = lepProjection({...basis,through:"2026-07-15"});
  const future = lepProjection({...basis,through:"2027-07-15"});
  const earnedOverNextYear = future.estimated - known.estimated;
  assert.equal(known.capital,100000);
  assert.equal(future.capital,102500);
  assert.ok(earnedOverNextYear > future.capital-known.capital);
});
