import {readFileSync} from "node:fs";
import {createContext, runInContext} from "node:vm";
import assert from "node:assert/strict";
import {test} from "node:test";

const context = createContext({console});
for (const path of ["prevision.js", "stockage.js", "financement.js", "flux.js", "foyer.js"]) {
  runInContext(readFileSync(new URL("../" + path, import.meta.url), "utf8"), context, {filename: path});
}
const {budgetForecast, budgetOccurrences, budgetActualRows, budgetSalaryCycle, budgetOccurrenceKey,
  budgetReadTempo, validateFinance, budgetExpenseAmount, budgetCreditDetails, budgetInsights, financeTransferLegs, financeLedger, financeSalarySplit, financeBankReconciliation} = runInContext(`({
    budgetForecast, budgetOccurrences, budgetActualRows, budgetSalaryCycle, budgetOccurrenceKey,
    budgetReadTempo, validateFinance, budgetExpenseAmount, budgetCreditDetails, budgetInsights, financeTransferLegs, financeLedger, financeSalarySplit, financeBankReconciliation
  })`, context);

const account = {id: "a", solde: 1000, date: "2026-01-01"};
const dateOf = row => row.date;
const label = value => String(value).toLowerCase();
const rule = (fields = {}) => ({id: "e", nom: "EDF", compteId: "a", date: "2026-01-31",
  montant: 80, mensuelle: true, nature: "variable", ...fields});
const row = (date, montant, fields = {}) => ({date, montant, nom: "EDF", compteId: "a", ...fields});
const project = fields => budgetForecast({account, dateOf, label, schedules: [], credits: [], expenses: [],
  asOf: "2026-01-15", through: "2026-02-28", ...fields});

test("solde initial, revenus futurs présents une seule fois et solde réel", () => {
  const salary = rule({id: "w", nature: "salaire", montant: 400, date: "2026-01-26"});
  const result = project({schedules: [salary], credits: [
    row("2026-01-25", 390, {rapprochement: budgetOccurrenceKey(salary, "2026-01-26")})
  ], expenses: [row("2026-01-01", 100), row("2026-01-05", 20), row("2026-01-20", 30)]});
  assert.equal(result.real, 98000);
  assert.equal(result.forecast, 174000);
  assert.equal(project({through: "2025-12-31"}), null);
});

test("cycles de salaire, date réelle du versement et fin exclusive", () => {
  const salary = rule({nature: "salaire", date: "2026-01-31"});
  const credits = [row("2026-01-29", 100, {rapprochement: budgetOccurrenceKey(salary, "2026-01-31")})];
  const cycle = budgetSalaryCycle([salary], "a", "2026-02-01", credits, dateOf);
  assert.equal(cycle.start, "2026-01-29");
  assert.equal(cycle.end, "2026-02-27");
  assert.equal(cycle.next, "2026-02-28");
});

test("historique saisonnier, médiane récente et montant confirmé", () => {
  const schedule = rule({estimation: "historique", date: "2026-01-15"});
  const history = budgetActualRows([], [row("2024-02-10", 120), row("2025-02-10", 160),
    row("2026-01-10", 60), row("2025-10-10", 40), row("2025-11-10", 50),
    row("2025-02-10", 500, {compteId: "b"})], dateOf);
  const feb = budgetOccurrences([schedule], "2026-02-01", "2026-02-28", history, label)[0];
  assert.equal(feb.cents, 14000);
  const recent = budgetOccurrences([schedule], "2026-03-01", "2026-03-31", history, label)[0];
  assert.equal(recent.cents, 6000);
  const confirmed = budgetOccurrences([{...schedule, confirmee: true}], "2026-02-01", "2026-02-28", history, label)[0];
  assert.equal(confirmed.cents, 8000);
  assert.equal(confirmed.status, "confirmé");
});

test("exception déplacée, rapprochement au débit réel, mensualité suivante inchangée", () => {
  const schedule = rule({exceptions: {"2026-01-31": {date: "2026-02-04", montant: 150, confirmee: true}}});
  const events = budgetOccurrences([schedule], "2026-02-01", "2026-02-28", [], label);
  assert.equal(events.length, 2);
  assert.equal(events[0].original, "2026-01-31");
  assert.equal(events[0].status, "confirmé");
  assert.equal(events[1].cents, 8000);
  const result = project({schedules: [schedule], asOf: "2026-02-10",
    expenses: [row("2026-02-05", 145, {rapprochement: events[0].key})]});
  assert.equal(result.real, 85500);
  assert.equal(result.forecast, 77500);
});

test("part personnelle, épargne plafonnée, crédit terminé et frais simulés", () => {
  const result = project({schedules: [
    rule({id: "credit", nature: "credit", fin: "2026-01-31", montant: 100}),
    rule({id: "goal", nature: "epargne", montant: 70, objectifId: "g"})
  ], goals: [{id: "g", cible: 200, montant: 100}],
  expenses: [row("2026-01-10", 100, {commun: true, quotePart: 25})],
  scenario: {date: "2026-02-12", montant: 200}});
  assert.equal(result.real, 90000);
  assert.equal(result.forecast, 50000);
  assert.equal(result.free, 57500);
  assert.equal(budgetExpenseAmount({commun: true, montant: 40}), 20);
});

test("date du premier découvert même lorsque le solde de fin de mois est positif", () => {
  const result = project({account: {...account, solde: 50},
    schedules: [rule({date: "2026-01-20", mensuelle: false}), rule({id: "w", nature: "salaire", date: "2026-01-25", montant: 100, mensuelle: false})]});
  assert.equal(result.forecast, 7000);
  assert.equal(result.overdraft, "2026-01-20");
});

test("lecture des échéances historiques, sauvegarde enrichie et validation EDF Tempo", () => {
  const legacy = {finance_echeances: JSON.stringify([{id: "old", date: "2026-01-31", nom: "Loyer",
    montant: 200, compteId: "a", mensuelle: true}])};
  assert.equal(validateFinance(legacy).finance_echeances, legacy.finance_echeances);
  const data = {finance_echeances: JSON.stringify([rule({exceptions: {"2026-01-31":
    {date: "2026-02-04", montant: 92, confirmee: false, source: "edf-tempo"}}})])};
  assert.equal(validateFinance(data).finance_echeances, data.finance_echeances);
  assert.throws(() => validateFinance({finance_echeances: JSON.stringify([rule({quotePart: 120})])}), /Quote-part/);
  assert.equal(budgetReadTempo('{"version":1,"date":"2026-01-31","montant":92}').montant, 92);
  assert.throws(() => budgetReadTempo('{"version":1,"date":"2026-02-31","montant":92}'), /invalide/);
});


test("compteur de mensualités, report en dehors du mois d’origine et fin du crédit", () => {
  const schedule = rule({nature: "credit", date: "2026-01-31", fin: "2026-03-31",
    exceptions: {"2026-02-28": {date: "2026-04-04", montant: 95, confirmee: true}}});
  const first = budgetOccurrenceKey(schedule, "2026-01-31");
  const third = budgetOccurrenceKey(schedule, "2026-03-31");
  const rows = [row("2026-01-31", 80, {rapprochement: first}),
    row("2026-03-31", 80, {rapprochement: third}), row("2026-04-04", 95, {compteId: "b"})];
  const result = budgetCreditDetails(schedule, rows, "2026-03-15", dateOf);
  assert.equal(result.installments.length, 3);
  assert.equal(result.installments[1].date, "2026-04-04");
  assert.equal(result.installments[1].number, 2);
  assert.equal(result.paid, 1);
  assert.equal(result.remaining, 2);
  assert.equal(result.openCents, 17500);
  assert.equal(result.next.date, "2026-03-31");
  assert.equal(budgetCreditDetails(schedule, rows, "2026-04-05", dateOf).overdue, 1);
  assert.equal(budgetCreditDetails({...schedule, mensuelle: false, exceptions: {}}, [], "2026-03-15", dateOf)
    .installments.length, 1);
});

test("Finance+ Intelligence explique les alertes et ignore une estimation sans débit", () => {
  const schedule = rule();
  const events = budgetOccurrences([schedule], "2026-01-01", "2026-02-28", [], label);
  const insights = budgetInsights({accounts: [{...account, nom: "Compte"}],
    projections: new Map([["a", {risk: "2026-02-10", monthly: {free: -100}}]]),
    financings: [{schedule: {nom: "Prêt test"}, details: {overdue: 2}}],
    events, posted: new Map([[events[0].key, row("2026-01-31", 90)]])});
  assert.equal(Array.from(insights, item => item.kind).join(","), "overdraft,budget,installments,variance");
  assert.equal(insights.at(-1).cents, 1000);
  assert.equal(insights.find(item => item.kind === "installments").count, 2);
});


test("virement à dates distinctes, en transit puis soldé, sans revenu ni dépense", () => {
  const b = {id: "b", date: account.date, solde: 100};
  const transfer = {id: "t", source: "a", destination: "b", montant: 200, debit: "2026-01-10", credit: "2026-01-18",
    debite: true, credite: true};
  const ledger = financeTransferLegs([transfer]);
  const source = project({ledger}), destination = project({ledger, account: b});
  assert.equal(source.real, 80000);
  assert.equal(destination.real, 10000);
  assert.equal(source.forecast + destination.forecast, 110000);
  assert.equal(source.flows[0].internal, true);
  assert.equal(ledger[0].id, ledger[1].id);
  assert.equal(ledger[0].cents + ledger[1].cents, 0);
  assert.equal(project({ledger, account: {...account, date: transfer.debit, solde: 800}}).real, 80000);
});

test("virement encore prévu à la date du solde de référence", () => {
  const transfer = {id: "t", source: "a", destination: "b", montant: 200, debit: account.date, credit: account.date,
    debite: false, credite: false};
  const source = project({ledger: financeTransferLegs([transfer])});
  assert.equal(source.real, 100000);
  assert.equal(source.forecast, 80000);
  assert.equal(source.minimum, 80000);
});

test("répartition variable et minima datés avant le salaire suivant", () => {
  const variable = {id: "b", date: account.date, solde: 60};
  const savings = {id: "s", date: account.date, solde: 500};
  const salary = rule({id: "salaire", nom: "Salaire", nature: "salaire", montant: 1500, date: "2026-01-05"});
  const data = {dateOf, label, credits: [row("2026-01-05", 1500, {nom: "Employeur",
    rapprochement: budgetOccurrenceKey(salary, "2026-01-05")})], expenses: [], ledger: [],
    schedules: [salary, rule({id: "loyer", nature: "fixe", montant: 1050, date: "2026-01-20"}),
      rule({id: "courses", compteId: "b", nature: "variable", montant: 160, date: "2026-01-25"})]};
  const input = {salary: account, variable, savings, today: "2026-01-10", data,
    transfers: [], variableTarget: 25000, savingsTarget: 10000, reserve: 40000};
  const result = financeSalarySplit(input);
  assert.equal(result.cycle.end, "2026-02-04");
  assert.equal(result.received, 150000);
  assert.equal(result.charges, 105000);
  assert.equal(result.available, 6000);
  assert.equal(result.variableSpend, 16000);
  assert.equal(result.max, 95000);
  assert.equal(result.amount, 19000);
  assert.equal(result.minimums.find(row => row.account.id === "b").cycleCents, 6000);
  assert.equal(result.minimums.find(row => row.account.id === "b").cents, 9000);
  assert.equal(result.safe, true);
  const retry = financeSalarySplit({...input, transfers: result.proposed, data: {...data, ledger: financeTransferLegs(result.proposed)}});
  assert.equal(retry.proposed.length, 0);
  const unsafe = financeSalarySplit({...input, reserve: 155000});
  assert.equal(unsafe.max, 0);
  assert.equal(unsafe.safe, false);
});

test("contrôle de solde et ajustement explicite sans revenu externe", () => {
  const data = {dateOf, label, credits: [], expenses: [row("2026-01-05", 10)], schedules: [], ledger: []};
  const observation = financeBankReconciliation(account, "2026-01-07", 97000, data);
  assert.equal(observation.calcule, 99000);
  assert.equal(project({...data, ledger: financeLedger([], [{...observation, ajuste: false}])}).real, 99000);
  assert.equal(project({...data, ledger: financeLedger([], [{...observation, ajuste: true}])}).real, 97000);
  assert.throws(() => financeBankReconciliation(account, "2025-12-31", 1, data), /précède/);
});

test("validation des liens et compatibilité des sauvegardes enrichies", () => {
  const transfer = {id: "t", source: "a", destination: "b", montant: 10, debit: "2026-01-02", credit: "2026-01-03",
    debite: true, credite: false, debitId: "import-a"};
  const snapshot = {finance_virements: JSON.stringify([transfer]),
    finance_rapprochements: JSON.stringify([{id: "obs", compteId: "a", date: "2026-01-04", calcule: 90000, constate: 89000, ajuste: true}])};
  assert.equal(validateFinance(snapshot).finance_virements, snapshot.finance_virements);
  assert.equal(validateFinance(snapshot).finance_rapprochements, snapshot.finance_rapprochements);
  assert.throws(() => validateFinance({finance_virements: JSON.stringify([{...transfer, source: "b"}])}), /invalide/);
  assert.throws(() => validateFinance({finance_virements: JSON.stringify([{...transfer, credite: true, debite: false}])}), /invalide/);
});

test("fréquences, jours courts, années bissextiles et plusieurs années", () => {
  const events = (fields, through = "2028-03-31") => Array.from(
    budgetOccurrences([rule(fields)], "2026-01-01", through, [], label), row => row.original);
  const monthly = events({frequence: "mensuelle", jour: 31});
  assert.equal(monthly.length, 27);
  assert.ok(monthly.includes("2026-02-28") && monthly.includes("2028-02-29") && monthly.includes("2027-04-30"));
  assert.deepEqual(events({frequence: "trimestrielle"}, "2026-12-31"), ["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31"]);
  assert.deepEqual(events({frequence: "semestrielle"}, "2026-12-31"), ["2026-01-31", "2026-07-31"]);
  assert.deepEqual(events({frequence: "annuelle"}, "2027-12-31"), ["2026-01-31", "2027-01-31"]);
  assert.deepEqual(events({frequence: "personnalisee", moisActifs: [2, 4, 12], moisExclus: [12]}, "2026-12-31"),
    ["2026-02-28", "2026-04-30"]);
});

test("exclusion ponctuelle, rétablissement, régularisation et révision des suivantes", () => {
  const charge = rule({nature: "fixe", frequence: "mensuelle", montant: 100, quotePart: 50,
    exceptions: {"2026-01-31": {date: "2026-01-31", montant: 100, exclue: true, confirmee: false},
      "2026-02-28": {date: "2026-02-28", montant: 175, confirmee: true}},
    revisions: {"2026-03-31": {montant: 200, confirmee: true}}});
  const result = project({schedules: [charge], through: "2026-04-30"});
  assert.equal(result.occurrences[0].excluded, true);
  assert.equal(result.forecast, 42500);
  assert.equal(result.free, 71250);
  const restored = project({schedules: [{...charge, exceptions: {"2026-02-28": charge.exceptions["2026-02-28"]}}],
    through: "2026-04-30"});
  assert.equal(restored.forecast, 32500);
  const actualExpense = row("2026-03-31", 130, {commun: true, rapprochement: budgetOccurrenceKey(charge, "2026-03-31")});
  const reconciled = project({schedules: [charge], expenses: [actualExpense], through: "2026-04-30"});
  assert.equal(reconciled.forecast, 49500);
  assert.equal(actualExpense.montant, 130);
});


test("réaffectation datée, débit rapproché préservé et découvert indépendant", () => {
  const personal = {...account, solde: 1000};
  const joint = {id: "j", date: account.date, solde: 200, propriete: "joint", decouvert: 100};
  const schedule = rule({montant: 500, nature: "fixe", quotePart: 60, commun: true, affectations: {"2026-02-01": "j"}});
  const old = row("2026-01-31", 500, {rapprochement: budgetOccurrenceKey(schedule, "2026-01-31"), commun: true, quotePart: 60});
  assert.equal(budgetExpenseAmount(old), 300);
  const scope = {schedules: [schedule], expenses: [old], asOf: "2026-02-08"};
  assert.equal(project({...scope, account: personal}).forecast, 50000);
  const forecast = project({...scope, account: joint});
  assert.equal(forecast.forecast, -30000);
  assert.equal(forecast.overdraft, "2026-02-28");
  assert.equal(project({...scope, account: {...joint, solde: null}}), null);
  const before = project({...scope, account: joint, ledger: [{account: "j", date: "2026-02-28", cents: 10000, settled: false}]});
  assert.equal(before.overdraft, "2026-02-28");
});

test("participation ponctuelle, confirmation, exclusion et dates du transfert", () => {
  const {financeContributionLegs} = runInContext("({financeContributionLegs})", context);
  const rule = {id: "p", frequence: "mensuelle", date: "2026-01-10", fin: "2026-03-10", montant: 500,
    participantId: "personne", espaceId: "foyer", destination: "j", source: "a",
    exceptions: {"2026-02-10": {date: "2026-02-10", montant: 600, exclue: true},
      "2026-03-10": {date: "2026-03-12", montant: 550, confirmee: true}}};
  const keys = legs => JSON.stringify(legs.map(row => [row.account, row.date, row.cents]));
  const legs = financeContributionLegs([rule], [], "2026-01-01", "2026-03-15");
  assert.equal(keys(legs), JSON.stringify([["a", "2026-01-10", -50000], ["j", "2026-01-10", 50000],
    ["a", "2026-03-12", -55000], ["j", "2026-03-12", 55000]]));
  const saved = [{participationKey: budgetOccurrenceKey(rule, "2026-03-10")}];
  assert.equal(financeContributionLegs([rule], saved, "2026-03-01", "2026-03-15").length, 0);
  assert.equal(financeContributionLegs([{...rule, source: "", frequence: "ponctuelle", exceptions: {}}], [],
    "2026-01-01", "2026-03-15").length, 1);
});

for (const path of ["continuite.js","budget.js"]) runInContext(readFileSync(new URL("../" + path,import.meta.url),"utf8"),context,{filename:path});
runInContext(`
  const financeDate = row => row.date || "";
  const financeLabel = value => String(value).toLowerCase();
  const monthControlsFinance = month => ({end: budgetDateOffset(budgetNextMonth(month) + "-01",-1)});
`,context);
const {financeMonthlyBudget, financeBudgetSummary} = runInContext("({financeMonthlyBudget,financeBudgetSummary})",context);

test("budget Finance+ 600/400 sans date, programmation et débit associé sans duplication", () => {
  const fixtures = [
    {id:"finance-legacy-40",nom:"Eau fictive",type:"fixe",montant:40},
    {id:"finance-legacy-100",nom:"Fixe fictive",type:"fixe",montant:100},
    {id:"finance-legacy-460",nom:"Autres fixes",type:"fixe",montant:460},
    {id:"finance-legacy-var",nom:"Variables fictives",type:"variable",montant:400},
    {id:"sans-provenance",nom:"Ancienne ligne indéterminée",type:"variable",montant:900}
  ];
  const monthly = (expenses=fixtures,schedules=[]) => financeMonthlyBudget({month:"2027-02",today:"2027-02-16",expenses,schedules,accounts:[account]});
  const amount = (rows,kind) => rows.filter(row => !kind || row.type === kind).reduce((sum,row) => sum + row.budgetCentsTotal,0);
  const initial = monthly();
  assert.equal(amount(initial,"fixe"),60000);
  assert.equal(amount(initial,"variable"),40000);
  assert.equal(financeBudgetSummary(initial).undated,100000);
  assert.equal(project({expenses:fixtures}).real,100000);
  const schedule = rule({id:"eau",date:"2027-02-15",montant:40,nature:"fixe",referenceBudgetId:fixtures[0].id});
  const planned = monthly(fixtures,[schedule]);
  assert.equal(amount(planned),100000);
  assert.equal(financeBudgetSummary(planned).undated,96000);
  assert.equal(project({schedules:[schedule],asOf:"2027-02-14",through:"2027-02-28"}).forecast,96000);
  const payment = row("2027-02-15",40,{type:"fixe",rapprochement:budgetOccurrenceKey(schedule,"2027-02-15")});
  const paid = monthly([...fixtures,payment],[schedule]);
  assert.equal(amount(paid),100000);
  assert.equal(financeBudgetSummary(paid).paid,4000);
  assert.equal(paid.find(item => item.id === fixtures[0].id).budgetRemaining,0);
  assert.equal(project({schedules:[schedule],expenses:[payment],asOf:"2027-02-16",through:"2027-02-28"}).flows.length,1);
  assert.equal(amount(monthly(fixtures,[{...schedule,arret:"2027-02-01"}])),100000);
  const classified = monthly(fixtures.map((item,index) => index === 1 ? {...item,type:"variable"} : item));
  assert.equal(amount(classified,"fixe"),50000);
  assert.equal(amount(classified,"variable"),50000);
});

test("mensualisations bornées, régularisation distincte et prévision incomplète", () => {
  const water = rule({id:"eau", date:"2027-02-10", fin:"2027-10-10", montant:51,
    mensualisation:true, regularisation:{date:"2027-12-10", montant:null, confirmee:false}, quotePart:50});
  const tax = rule({id:"taxe", date:"2027-01-15", fin:"2027-10-15", montant:50,
    mensualisation:true, regularisation:{date:"2027-11-16", montant:null, confirmee:false}});
  const validate = runInContext("validateBudgetSchedule", context);
  for (const [schedule, count] of [[water,9],[tax,10]]) {
    validate(schedule);
    const events = budgetOccurrences([schedule],"2027-01-01","2028-12-31",[],label);
    const monthly = events.filter(event => !event.regularisation);
    assert.equal(monthly.length,count);
    assert.equal(monthly[0].date,schedule.date);
    assert.equal(monthly.at(-1).date,schedule.fin);
    assert.equal(events.at(-1).date,schedule.regularisation.date);
    assert.equal(events.at(-1).cents,null);
    assert.equal(events.at(-1).personal,null);
  }
  const parameters = {account:{...account,date:"2027-01-01"},asOf:"2027-01-01",through:"2027-12-31"};
  const result = project({...parameters,schedules:[water]});
  assert.equal(result.forecast,54100);
  assert.equal(result.incomplete,true);
  assert.equal(result.unknown[0].date,"2027-12-10");
  const amended = {...water,exceptions:{
    "2027-08-10":{date:"2027-08-10",montant:51,exclue:true,confirmee:false},
    "2027-12-10":{date:"2027-12-11",montant:63,confirmee:true}
  }};
  validate(amended);
  const final = project({...parameters,schedules:[amended]});
  assert.equal(final.forecast,52900);
  assert.equal(final.incomplete,false);
  assert.equal(final.occurrences.at(-1).personal,3150);
});

test("reprise de 6 sur 24, confirmation et rapprochement non cumulables", () => {
  const {financeCreditEnd,validateBudgetSchedule} = runInContext("({financeCreditEnd,validateBudgetSchedule})",context);
  assert.equal(financeCreditEnd("2028-01-31",2),"2028-02-29");
  assert.equal(financeCreditEnd("2027-01-31",2),"2027-02-28");
  const loan = rule({nature:"credit", montant:50.31,date:"2026-01-15",fin:"2027-12-15",
    financement:{type:"informatique",nombre:24,reprise:{nombre:6,date:"2026-06-15"}}});
  validateBudgetSchedule(loan);
  const resumed = budgetCreditDetails(loan,[],"2026-07-20",dateOf);
  assert.equal(resumed.paid,6);
  assert.equal(resumed.percent,25);
  assert.equal(resumed.remaining,18);
  assert.equal(resumed.openCents,90558);
  const confirmed = {...loan,financement:{...loan.financement,confirmations:{"2026-07-15":"2026-07-20"}}};
  const real = row("2026-07-15",50.31,{rapprochement:budgetOccurrenceKey(loan,"2026-07-15")});
  const result = budgetCreditDetails(confirmed,[real],"2026-07-20",dateOf);
  assert.equal(result.paid,7);
  assert.equal(result.percent.toFixed(2),"29.17");
  assert.equal(result.remaining,17);
  assert.equal(result.openCents,85527);
  const forecast = project({schedules:[confirmed],asOf:"2026-07-20",through:"2026-07-31"});
  assert.equal(forecast.real,100000);
  assert.equal(forecast.forecast,100000);
  const reconciled = project({schedules:[confirmed],expenses:[real],asOf:"2026-07-20",through:"2026-07-31"});
  assert.equal(reconciled.real,94969);
  assert.equal(reconciled.forecast,94969);
});

test("fin effective, dernière mensualité reportée, clôture et budget libéré", () => {
  const {financeCreditRelease} = runInContext("({financeCreditRelease})",context);
  const schedule = rule({nature:"credit",montant:50.31,date:"2026-01-31",fin:"2026-02-28",
    financement:{type:"informatique",nombre:2,reprise:{nombre:0},derniere:37},
    exceptions:{"2026-02-28":{date:"2026-03-03",montant:37,confirmee:true}}});
  const details = budgetCreditDetails(schedule,[],"2026-01-20",dateOf);
  assert.equal(details.final,"2026-03-03");
  assert.equal(details.openCents,8731);
  assert.equal(budgetCreditDetails(schedule,[],"2026-03-04",dateOf).overdue,2);
  const closed = {...schedule,arret:"2026-02-05",financement:{...schedule.financement,cloture:{date:"2026-02-04",motif:"anticipe"}}};
  assert.equal(budgetCreditDetails(closed,[],"2026-02-05",dateOf).percent,100);
  assert.equal(project({schedules:[closed],asOf:"2026-02-05",through:"2026-03-31"}).forecast,100000);
  const release = [[50.31,"2026-03-03"],[152,"2026-04-15"],[50.31,"2026-09-10"]].map(([montant,final]) =>
    ({schedule:{montant},details:{final}}));
  const result = financeCreditRelease(release,"2026-01-01");
  assert.equal(result[0].date,"2026-03-04");
  assert.deepEqual(Array.from(result,item => item.cumulative),[5031,20231,25262]);
  assert.equal(result[2].cumulative * 12,303144);
  const joint = [{schedule:{montant:750,commun:true,quotePart:50},details:{final:"2026-11-30"}}];
  assert.equal(financeCreditRelease(joint,"2026-01-01")[0].cents,37500);
  assert.equal(financeCreditRelease(joint,"2026-01-01","joint")[0].cents,75000);
});

test("fin du financement absent des budgets futurs, sans supprimer la référence", () => {
  const {financeMonthlyBudget} = runInContext("({financeMonthlyBudget})",context);
  const loan = rule({id:"termine",referenceBudgetId:"ref",nature:"credit",montant:50.31,
    date:"2026-01-15",fin:"2026-02-15"});
  const parameters = {today:"2026-01-01",schedules:[loan],accounts:[account],
    expenses:[{id:"ref",type:"fixe",montant:50.31,referenceBudget:true}]};
  assert.equal(financeMonthlyBudget({...parameters,month:"2026-02"})[0].budgetCentsTotal,5031);
  assert.equal(financeMonthlyBudget({...parameters,month:"2026-03"}).length,0);
  assert.equal(parameters.expenses.length,1);
});
