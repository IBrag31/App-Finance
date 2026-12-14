import {test} from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";

const ctx=createContext({crypto:webcrypto});
for(const file of ["prevision","stockage","financement","flux","foyer","groupes","intelligence"]){
  runInContext(readFileSync(new URL("../"+file+".js",import.meta.url),"utf8"),ctx);
}
const {creditStats,compareCredits,creditSorts,assignGroup,budgetCreditDetails,financeCreditRelease,
  validateBudgetSchedule,budgetForecast,firstNegative}=runInContext(`({creditStats,compareCredits,
  creditSorts,assignGroup,budgetCreditDetails,financeCreditRelease,validateBudgetSchedule,budgetForecast,firstNegative})`,ctx);
const today="2026-01-01";
const rule=(fields={})=>({id:"A",date:"2026-01-05",fin:"2035-12-05",montant:250,nature:"credit",
  frequence:"mensuelle",compteId:"x",financement:{nombre:120,type:"immobilier",reprise:{nombre:0},taux:0,...fields}});
const item=(s,day=today)=>({schedule:s,details:budgetCreditDetails(s,[],day,r=>r.date)});
const periods=[{start:"2026-01-01",end:"2027-12-31",amount:0,insurance:0},
  {start:"2028-01-01",end:"2032-12-31",amount:150,insurance:0},
  {start:"2033-01-01",end:"2035-12-31",amount:250,insurance:0}];

test("capital pondéré, dates comparables et valeurs partielles",()=>{
  const a=item(rule({capital:100000,restant:70000,dateRestant:today}));
  const b=item(rule({capital:20000,restant:10000,dateRestant:"2025-12-12"}));
  const stats=creditStats([a,b],"2026-01-07");
  assert.equal(stats.principal.value,12000000);
  assert.equal(stats.balance,8000000);
  assert.equal(stats.cost,50000);
  assert.equal(stats.progress.toFixed(2),"33.33");
  assert.equal(creditStats([a,b],"2026-05-01").progress,null);
  assert.equal(creditStats([a,item(rule())],today).balance,null);
  assert.equal(creditStats([a,item(rule())],today).remaining.partial,true);
});

test("adhésion unique et déplacement sans mutation de la liste d’origine",()=>{
  const groups=[{id:"g",members:["1","2"]},{id:"h",members:["3"]}];
  const result=assignGroup(groups,groups[1],["3","2"]);
  assert.deepEqual(result[0].members,["1"]);
  assert.deepEqual(result[1].members,["3","2"]);
  assert.deepEqual(groups[0].members,["1","2"]);
});

test("tous les tris, inconnus en dernier et égalités stables",()=>{
  const a={id:"a",name:"A",end:"2026",cost:50,progress:1,open:90,balance:10};
  const b={id:"b",name:"B",end:"2027",cost:51,progress:2,open:95,balance:11};
  for(const key of Object.keys(creditSorts)){
    const compare=compareCredits(key,["b","a"]);
    const sorted=[{},b,a].sort(compare);
    assert.equal(sorted[0],key==="manual"||key.startsWith("-")?b:a);
    assert.equal(sorted[2].id,undefined);
    assert.equal(compare(a,a)===0,true);
  }
});

test("taux zéro avec et sans différé, assurance, intervalles non renseignés et paliers",()=>{
  assert.equal(item(rule()).details.total,120);
  const c=rule({periods,reprise:{nombre:1,date:"2028-01-05"}});
  validateBudgetSchedule(c);
  const loan=item(c,"2028-01-07");
  assert.equal(loan.details.paid,1);
  assert.equal(loan.details.overdue,0);
  assert.equal(loan.details.total,96);
  assert.equal(loan.details.openCents,59*15000+36*25000);
  const insured=rule({deferEnd:"2027-12-31",deferred:12,repay:"2028-01-05"});
  assert.equal(item(insured).details.installments[0].cents,1200);
  assert.equal(item(rule({deferEnd:"2027-12-31"})).details.installments[0].date,"2028-01-05");
  assert.throws(()=>validateBudgetSchedule(rule({periods:[periods[1],periods[1]]})));
  assert.equal(item(rule({periods:[periods[2]]})).details.total,36);
  const steps=financeCreditRelease([item(c)],today);
  assert.deepEqual(Array.from(steps,x=>x.cents),[-15000,-10000,25000]);
});

for(const [name,opening,credit,final,risk] of [
  ["solde suffisant",500,"2026-01-02",10000,undefined],
  ["fonds insuffisants",100,"2026-01-02",-30000,"2026-01-03"],
  ["risque temporaire",500,"2026-01-04",10000,"2026-01-03"]]){
  test("compte commun · "+name,()=>{
    const result=budgetForecast({account:{id:"x",solde:opening,date:today,propriete:"joint",decouvert:150},
      schedules:[],credits:[],expenses:[{compteId:"x",date:"2026-01-03",montant:600}],
      ledger:[{account:"x",participation:true,cents:20000,date:credit},{account:"x",participation:true,cents:90000,date:today,settled:true}],
      dateOf:r=>r.date,label:x=>x,asOf:today,through:"2026-01-31"});
    assert.equal(result.forecast,final);
    assert.equal(firstNegative(result,today)?.date,risk);
    assert.equal(result.overdraft,opening===100?risk:null);
  });
}

test("reconstitution par jour et premier solde négatif",()=>{
  const result=budgetForecast({account:{id:"x",solde:350,date:today},schedules:[],credits:[],
    expenses:[120,145.42,170].map((montant,i)=>({compteId:"x",montant,date:"2026-01-0"+(2+i)})),
    dateOf:r=>r.date,label:x=>x,asOf:today,through:"2026-01-31"});
  assert.deepEqual(Array.from(result.timeline,x=>x.cents),[23000,8458,-8542]);
  assert.equal(firstNegative(result,today).cents,-8542);
});
