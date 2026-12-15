import {readFileSync} from "node:fs";
import {createContext,runInContext} from "node:vm";
import assert from "node:assert/strict";
import {test} from "node:test";

const context = createContext({});
for (const path of ["flux.js","prevision.js","suppressions.js"]) {
  runInContext(readFileSync(new URL("../" + path,import.meta.url),"utf8"),context,{filename:path});
}
runInContext('const hasScheduleFinance = (row, rule) => typeof row.rapprochement === "string" && JSON.parse(row.rapprochement)[0] === String(rule.id)',context);
const remove = runInContext("prepareBalanceDeletion",context);
const snapshot = values => Object.fromEntries(Object.entries(values).map(([key,value]) => [key,JSON.stringify(value)]));
const date = "2026-04-04";
const linked = id => JSON.stringify([id,date]);

test("stable numeric IDs and strings remove exactly one record", () => {
  const values = snapshot({depensesDetail:[{id:11,montant:1},{id:"uuid",montant:2},{id:22,montant:3}]});
  const result = remove(values,"depensesDetail","11");
  assert.deepEqual(JSON.parse(result.next.depensesDetail).map(row=>row.id),["uuid",22]);
  assert.throws(()=>remove(values,"depensesDetail",33),/introuvable/);
  assert.throws(()=>remove(snapshot({depensesDetail:[{id:11},{id:"11"}]}),"depensesDetail",11),/ambigu/);
  assert.equal(JSON.parse(values.depensesDetail).length,3);
});

test("recorded payment returns its installment to review, cascade preserves bank payments", () => {
  const rule = {id:"reg",referenceBudgetId:1,nature:"variable",exceptions:{[date]:{montant:12}}};
  const rows = [{id:1,referenceBudget:true},{id:2,rapprochement:linked("reg")}];
  const before = snapshot({depensesDetail:rows,finance_echeances:[rule]});
  const payment = remove(before,"depensesDetail",2);
  assert.equal(payment.next.finance_echeances,before.finance_echeances);
  const reference = remove(before,"depensesDetail",1);
  assert.equal(reference.complex,true);
  assert.deepEqual(JSON.parse(reference.next.depensesDetail),[{id:2,rapprochement:""}]);
  assert.equal(reference.next.finance_echeances,"[]");
});

test("group of four loans and individual removal preserve linked payments and members", () => {
  const rules = Array.from({length:4},(_,i)=>({id:"credit"+i,nature:"credit",referenceBudgetId:"ref"+i}));
  const members = rules.map(row=>row.id);
  const initial = snapshot({depensesDetail:[{id:"ref0",referenceBudget:true},{id:"pay",rapprochement:linked("credit0"),montant:50}],
    finance_echeances:rules,finance_groupes:[{id:"g",members}]});
  assert.equal(remove(initial,"finance_groupes","g").next.finance_echeances,initial.finance_echeances);
  const result = remove(initial,"finance_echeances","credit0");
  assert.deepEqual(JSON.parse(result.next.finance_groupes)[0].members,members.slice(1));
  assert.deepEqual(JSON.parse(result.next.depensesDetail),[{id:"ref0",referenceBudget:false},{id:"pay",rapprochement:"",montant:50}]);
});

test("cash withdrawal replay respects later reconciled balance and retains identifiers", () => {
  const initial = snapshot({especes:36,finance_cash_history:[
    {id:"add",type:"ajout",delta:2000,solde:3000},{id:"withdraw",type:"retrait",delta:-500,solde:2500},
    {id:"counted",type:"solde",delta:1000,solde:3500},{id:"last",type:"ajout",delta:100,solde:3600}
  ]});
  const result = remove(initial,"finance_cash_history","withdraw");
  assert.equal(result.next.especes,"36");
  assert.deepEqual(JSON.parse(result.next.finance_cash_history).map(row=>[row.id,row.delta]),[["add",2000],["counted",500],["last",100]]);
  assert.equal(remove(initial,"finance_cash_history","last").next.especes,"35");
});

test("transfer, participation, bank account and LEP dependencies", () => {
  const transfer = {id:"t",source:"a",destination:"b"};
  const initial = snapshot({finance_virements:[transfer],finance_comptes:[{id:"a",solde:0},{id:"b",solde:0}],
    finance_participations:[{id:"part",source:"a",destination:"b"}]});
  assert.equal(remove(initial,"finance_virements","t").next.finance_virements,"[]");
  assert.equal(remove(initial,"finance_participations","part").next.finance_participations,"[]");
  assert.throws(()=>remove(initial,"finance_comptes","a"),/opérations associées/);
  assert.throws(()=>remove({...initial,finance_virements:JSON.stringify([{...transfer,debitId:12}])},"finance_virements","t"),/associées/);
  const lep = snapshot({revenusDetail:[{id:"i",lepAnnee:2026},{id:"p"}],
    finance_comptes:[{id:"l",lep:{taux:[{bps:250}],valeurs:{"operation:p":date}}}]});
  const next = remove(lep,"revenusDetail","p").next;
  assert.deepEqual(JSON.parse(next.finance_comptes)[0].lep,{taux:[{bps:250}],valeurs:{}});
  assert.equal(remove(lep,"revenusDetail","i").next.finance_comptes,lep.finance_comptes);
});

test("Atelier, saving operations and assigned saving goals", () => {
  const initial = snapshot({atelier:[{id:"device",achat:50,vente:80}],epargneHistorique:[{id:"saving"}],
    finance_objectifs_epargne:[{id:"goal"}],finance_echeances:[{id:"r",objectifId:"goal"}]});
  assert.equal(remove(initial,"atelier","device").next.atelier,"[]");
  assert.equal(remove(initial,"epargneHistorique","saving").next.epargneHistorique,"[]");
  assert.throws(()=>remove(initial,"finance_objectifs_epargne","goal"),/programmation/);
});

test("removing a bank operation unlinks its Atelier device without deleting financial details", () => {
  const initial = snapshot({atelier:[{id:"device",achat:50,vente:80,achatTransactionId:"p"}],depensesDetail:[{id:"p"}]});
  const result = remove(initial,"depensesDetail","p");
  assert.deepEqual(JSON.parse(result.next.atelier),[{id:"device",achat:50,vente:80}]);
  assert.equal(result.complex,true);
});
