"use strict";

function firstNegative(forecast,today) {
  const opening=forecast.timeline.findLast(day=>day.date<=today)?.cents??forecast.opening;
  return opening<0?{date:today,cents:opening}:forecast.timeline.find(day=>day.date>today && day.cents<0);
}

function intelligenceCards(insights,{today,accounts,projections,financings,expenses,schedules}) {
  const cards=[...insights];
  const ignored=creditPrefs().ignored||[];
  for(const {schedule,details} of financings) {
    if (!details.incomplete && !details.closed && details.remaining && !details.overdue && details.final>=today && details.final<=budgetDateOffset(today,90))
      cards.push({kind:"ending",name:schedule.nom,schedule,details,date:details.final,cents:financeCreditMonthly(schedule,details.final)});
  }
  for(const row of recurringFinance(expenses.filter(e=>financeDate(e)<=today&&!e.rapprochement))) {
    const key=JSON.stringify([row.compteId,financeLabel(row.nom),budgetCents(row.montant)]);
    if(ignored.includes(key)||schedules.some(s=>!balanceRecurringEnded(s)&& !budgetIncome(budgetKind(s)) &&
      budgetFrequency(s)!=="ponctuelle" && (String(s.compteId||"")===String(row.compteId||"")||
      Object.values(s.affectations||{}).includes(row.compteId)) && financeLabel(s.nom)===financeLabel(row.nom))) continue;
    cards.push({kind:"repeat",key,name:row.nom,row,date:row.posted,cents:budgetCents(row.montant)});
  }
  const month=today.slice(0,7), limit=budgetCents(Number(financeStore.getItem("objectifDepenses")||0));
  if(limit>0){
    const rows=balanceExpenseRows({month}).filter(r=>!financeExpenseExceptional(r));
    const total=balanceExpenseTotal(rows);
    if(total>limit) cards.push({kind:"limit",name:"Dépenses courantes",date:today,cents:total-limit,limit,total,rows});
  }
  for(const card of cards){
    const {schedule,event,row,kind}=card;
    const id=event?.compteId??schedule?.compteId??row?.compteId;
    card.account??=accounts.find(a=>sameFinanceId(a.id,id));
    card.id=JSON.stringify([kind,card.source,card.key||event?.key||schedule?.id||card.account?.id,card.date]);
    card.title={overdraft:"Risque de découvert",budget:"Budget libre négatif",limit:"Plafond mensuel dépassé",
      installments:card.count+" échéance(s) passée(s) à vérifier",variance:"Débit supérieur à la prévision",
      foyer:card.message,repeat:"Dépense mensuelle probable",ending:"Dernière mensualité prévue"}[kind];
    card.level=({overdraft:"Risque financier",budget:"Risque financier",limit:"Risque financier",repeat:"Suggestion",ending:"Information"})[kind]||"À vérifier";
  }
  return cards;
}

const balanceInsightLevels = ["Risque financier","À vérifier","Suggestion"];
let balanceInsightCounts = [0,0,0];
let balanceInsightFilter = "";

function renderInsightCounters(node) {
  node.replaceChildren();
  for (const [index,label] of ["Risques financiers","Paiements à vérifier","Suggestions"].entries()) {
    const item = document.createElement("div");
    const count = document.createElement("strong");
    count.textContent = balanceInsightCounts[index];
    item.append(count,label);
    node.append(item);
  }
}

function renderFinanceIntelligence(insights,context) {
  const list = document.getElementById("finance-insights");
  const ahead = document.getElementById("insight-ahead");
  const suggestions = document.getElementById("insight-suggestions");
  for (const node of [list,ahead,suggestions]) node.replaceChildren();
  const cards = intelligenceCards(insights,context);
  balanceInsightCounts = balanceInsightLevels.map(level => cards.filter(card => card.level === level).length);
  renderInsightCounters(document.getElementById("insight-counts"));
  const incomplete = context.financings.some(i => i.details.incomplete) || !context.projections.size ||
    [...context.projections.values()].some(p => !p.forecast || p.forecast.incomplete) ||
    context.accounts.some(a => a.date > context.today || a.solde == null) || cards.some(c => c.kind === "foyer");
  document.getElementById("insight-state").textContent = incomplete ? "Prévisions partielles. Vérifiez les soldes et les échéances." :
    balanceInsightCounts[0] ? "Des risques demandent votre attention." : balanceInsightCounts[1] ?
      "Des paiements restent à vérifier." : "Aucun risque détecté dans les prévisions.";
  for (const card of cards) {
    const li = document.createElement("li");
    li.dataset.insight = card.kind;
    li.dataset.level = card.level;
    const button = creditAction(li,"",() => openInsight(card));
    button.innerHTML = balanceIcon(card.schedule ? "credit" : card.account ? "bank" : "bolt") +
      `<span><small>${card.level}</small><strong>${escapeFinance(card.name)}</strong>${escapeFinance(card.title)}
      <small>${[card.date && balanceFormatDate(card.date),card.cents != null && balanceMoney(card.cents)].filter(Boolean).join(" · ")}</small></span>›`;
    (card.level === "Suggestion" ? suggestions : card.level === "Information" ? ahead : list).append(li);
  }
  const through = budgetDateOffset(context.today,90);
  for (const step of financeCreditRelease(context.financings,context.today).filter(step => step.date <= through).slice(0,3)) {
    plannerRowFinance(ahead,"Variation du budget libre",balanceFormatDate(step.date) + " · " + balanceMoney(step.cents) + " / mois",
      [["Financements",() => showSection("credits")]]);
  }
  const next = balanceCalendarEvents(context.today,through).find(event => event.due);
  if (next) plannerRowFinance(ahead,next.title,balanceFormatDate(next.date) + " · " +
    (next.cents == null ? "Montant à confirmer" : balanceMoney(next.cents)),[["Voir l’échéance",() => openBalanceCalendarRow(next)]]);
  if (!ahead.children.length) plannerRowFinance(ahead,"Aucune variation connue sur 90 jours","",[]);
  if (!suggestions.children.length) {
    const history = new Set(context.expenses.filter(row => !row.rapprochement && financeDate(row) <= context.today)
      .map(row => financeDate(row)?.slice(0,7)).filter(Boolean));
    plannerRowFinance(suggestions,history.size < 3 ? "Historique insuffisant" : "Aucune nouvelle suggestion",
      history.size < 3 ? "Trois mois consécutifs de débits identiques sont nécessaires." : "",[]);
  }
  const filters = [...document.querySelectorAll("[data-insight-filter]")];
  const applyFilter = () => {
    for (const button of filters) button.setAttribute("aria-pressed",String(button.dataset.insightFilter === balanceInsightFilter));
    for (const row of list.children) row.hidden = Boolean(balanceInsightFilter && row.dataset.level !== balanceInsightFilter);
    document.getElementById("insight-empty").hidden = [...list.children].some(row => !row.hidden);
  };
  for (const button of filters) button.onclick = () => {
    balanceInsightFilter = button.dataset.insightFilter;
    applyFilter();
  };
  applyFilter();
}

function riskGraph(account,forecast,day) {
  const points=[{date:account.date,cents:forecast.opening},...forecast.timeline.filter(d=>d.date<=day.date),day];
  const threshold=budgetCents(account.seuil||0);
  const low=Math.min(...points.map(p=>p.cents)), high=Math.max(threshold,...points.map(p=>p.cents));
  const x=d=>6+288*(Date.parse(d)-Date.parse(account.date))/Math.max(1,Date.parse(day.date)-Date.parse(account.date));
  const y=v=>109-100*(v-low)/Math.max(1,high-low);
  return `<svg viewBox="0 0 300 120" role="img" aria-label="Solde prévu au ${balanceFormatDate(day.date)}">
    <rect x="4" y="${y(0)}" width="292" height="${115-y(0)}" fill="#df827a" opacity=".23"/>
    <path d="M4 ${y(0)}H296" stroke="currentColor"/>
    ${threshold?`<path d="M4 ${y(threshold)}H296" stroke="currentColor" stroke-dasharray="4 4"/>`:""}
    <path fill="none" stroke="#D4B77D" stroke-width="2" d="M6 ${y(points[0].cents)} ${points.map(p=>"H"+x(p.date)+"V"+y(p.cents)).join(" ")}"/>
    <circle cx="${x(day.date)}" cy="${y(day.cents)}" r="4" fill="#df827a"/></svg>`;
}

function simulateInsight(account,date) {
  const today=getDateAujourdhui();
  openModal("Simulation locale",'<label>Montant reçu (€)<input type="number" step=".01" min=".01" class="modal-input"></label><output></output><p>Aucun mouvement enregistré. Les participations restent inchangées.</p>');
  const input=document.querySelector("#modalContent input");
  const source=document.createElement("select");
  source.className="modal-input";
  source.setAttribute("aria-label","Compte source");
  source.add(new Option(financeJoint(account)?"Participation extérieure":"Aperçu du compte destinataire",""));
  const accounts=financeAccounts().filter(a=>!sameFinanceId(a.id,account.id)&&a.solde!=null&&a.date<=today);
  for(const a of accounts)source.add(new Option("Depuis "+a.nom,a.id));
  input.parentElement.before(source);
  const output=document.querySelector("#modalContent output");
  source.onchange=()=>input.oninput();
  input.oninput=()=>{
    const cents=budgetCents(input.valueAsNumber);
    if(!Number.isSafeInteger(cents)||cents<=0){output.textContent="";return}
    const result=financeProjection(account,date,financeSchedules(),window.revenusDetail,window.depensesDetail,today,null,
      [{account:account.id,date:today,cents,settled:false}]);
    output.textContent=account.nom+" au "+balanceFormatDate(date)+" après réception aujourd’hui · "+balanceMoney(result.forecast);
    const from=accounts.find(a=>sameFinanceId(a.id,source.value));
    if(from){
      const other=financeProjection(from,date,financeSchedules(),window.revenusDetail,window.depensesDetail,today,null,
        [{account:from.id,date:today,cents:-cents,settled:false}]);
      output.textContent+=" · "+from.nom+" après virement · "+balanceMoney(other.forecast)+" · minimum "+balanceMoney(other.minimum);
    }
  };
}

function openInsight(card) {
  const {kind,account:a,schedule:s,details:d,forecast:f,date,cents,event,transaction}=card;
  const money=balanceMoney,fmt=balanceFormatDate;
  openModal(card.name,'<h3 id="insight-title"></h3><ul class="finance-list" id="insight-detail"></ul>');
  document.querySelector("#insight-title").textContent=card.title;
  const list=document.querySelector("#insight-detail");
  const row=(title,value,actions=[])=>plannerRowFinance(list,title,value,actions);
  if(event?.schedule?.objectifId)row("Objectif d’épargne","Versement programmé",[["Épargne",()=>{closeModal();showSection("epargne")}]]);
  if(f?.flows.some(flow=>flow.event?.schedule?.objectifId&&flow.date<=date))
    row("Objectifs d’épargne","Versements inclus dans la prévision",[["Épargne",()=>{closeModal();showSection("epargne")}]]);

  const back=()=>{closeModal();showSection("intelligence")};
  if(kind==="overdraft"||kind==="budget"){
    row("Solde de départ · "+fmt(a.date),money(f.opening));
    const checked=financeStatements().filter(r=>sameFinanceId(r.compteId,a.id)&&r.date>=a.date)
      .sort((x,y)=>x.date.localeCompare(y.date)).at(-1);
    if(checked)row("Dernier solde constaté · "+fmt(checked.date),money(checked.constate)+
      (checked.ajuste?" · ajustement inclus dans les opérations":" · sans ajustement"));
    if(kind==="overdraft")row("Pourquoi ce risque ?","Les sorties connues dépassent le solde de départ et les entrées cumulées à cette date. La banque peut appliquer un autre ordre dans la journée.");
    if(f.incomplete) row("Prévision partielle","Des montants restent à préciser.");
    if(kind==="overdraft"){
      const limit=budgetCents(a.decouvert||0);
      row("Premier solde négatif prévu · "+fmt(date),money(cents)+" · "+money(-cents)+" pour revenir à zéro");
      row("Découvert autorisé · "+money(limit),cents < -limit?"Limite dépassée":"Dans la limite autorisée");
      if(f.overdraft && f.overdraft>date)row("Limite dépassée plus tard",fmt(f.overdraft));
      if(a.seuil>0)row("Seuil de sécurité · "+money(budgetCents(a.seuil)),money(budgetCents(a.seuil)-cents)+" manquants");
      if(!balanceState.masked)list.insertAdjacentHTML("beforebegin",riskGraph(a,f,{date,cents}));
    } else row("Budget libre au "+fmt(date),money(cents)+" · projection selon votre part des dépenses.");
    const flows=f.flows.filter(flow=>flow.date<=date);
    if(financeJoint(a))row("Participations reçues depuis le solde",money(flows.filter(x=>x.participation&&x.settled&&x.cents>0).reduce((v,x)=>v+x.cents,0)));
    for(const [label,match] of [["Revenus attendus",x=>!x.internal&&x.cents>0],["Prélèvements attendus",x=>!x.internal&&x.cents<0],
      ["Virements prévus hors participations",x=>x.internal&&!x.participation],["Participations attendues",x=>x.participation&&x.cents>0],
      ["Participations à verser",x=>x.participation&&x.cents<0]])
      row(label,money(flows.filter(x=>!x.settled&&match(x)).reduce((v,x)=>v+x.cents,0)));
    const ops=document.createElement("details");
    ops.innerHTML='<summary>Voir les opérations concernées</summary><p>Soldes de fin de journée. Ordre bancaire inconnu dans la journée.</p><ul class="finance-list"></ul>';
    list.after(ops);
    const byDate=new Map();
    for(const flow of flows){
      if(!byDate.has(flow.date))byDate.set(flow.date,[]);
      byDate.get(flow.date).push(flow);
    }
    for(const day of f.timeline.filter(p=>p.date<=date)){
      for(const flow of byDate.get(day.date)||[]){
        const transfer=flow.entry&&financeTransfers().find(t=>t.id===flow.entry.id);
        const action=flow.row?()=>flow.income?showBalanceIncome(flow.row):showBalanceExpense(flow.row):
          flow.event?()=>{openExpenseCalendar(flow.event.date);selectBalanceAccount(String(a.id))}:transfer?()=>editFinanceTransfer(transfer):null;
        plannerRowFinance(ops.lastElementChild,flow.name||"Mouvement",money(flow.cents)+(flow.settled?" · enregistré":" · prévu")+(flow.event && flow.date!==flow.event.date?" · prévu initialement le "+fmt(flow.event.date):""),action?[["Voir",action]]:[]);
      }
      plannerRowFinance(ops.lastElementChild,fmt(day.date),money(day.cents),[]);
    }
    row("Prévisions",fmt(date),[["Voir les prévisions",()=>{closeModal();selectBalanceAccount(String(a.id));showSection("resume");document.querySelector("#balance-chart").scrollIntoView()}],
      ["Calendrier",()=>{openExpenseCalendar(date);selectBalanceAccount(String(a.id))}],
      [financeJoint(a)?"Simuler une participation supplémentaire":"Simuler un virement interne",()=>simulateInsight(a,date)]]);
  }
  if(kind==="installments"||kind==="ending"){
    const ref=s.financement?.reprise;
    if(kind==="installments")row("Paiement à vérifier","Échéance passée sans rapprochement ni confirmation. Elle peut encore peser sur la prévision. Si elle figure déjà dans le solde, choisissez « Déjà payé » sans créer de débit.");
    row("Situation déclarée",ref?.date?ref.nombre+" payées au "+fmt(ref.date):"Non renseignée",
      [["Voir le financement",()=>showFinanceCreditDetails(s)],["Échéancier",()=>showFinanceCredit(s)],["Vérifier la situation",()=>editFinanceCredit(s)]]);
    if(kind==="ending") row("Fin prévue le "+fmt(date),d.remaining+" restantes · "+money(cents)+" / mois libérés · ma part "+money(budgetPersonal(cents,budgetExpenseShare(s)))+" · clôture non confirmée");
    for(const item of d.installments.filter(i=>i.overdue)){
      const bank=financeAccounts().find(b=>sameFinanceId(b.id,item.compteId));
      row(fmt(item.date)+" · "+money(item.cents), (bank?.nom||"Compte inconnu")+" · paiement non confirmé, sans preuve d’impayé",
        [["Associer une dépense",()=>showFinanceReconciliation(s,item.date,item.original,item.cents)],
         ["Déjà payé · sans débit",()=>confirmFinanceCreditPayment(s,item)],["Corriger",()=>editFinanceOccurrence(item)]]);
    }
  }
  if(kind==="variance")row(fmt(date),money(event.cents)+" prévus · "+money(budgetCents(transaction.montant))+" débités",
    [["Voir la dépense",()=>showBalanceExpense(transaction)]]);
  if(kind==="foyer"){
    if(card.transfer)row("Participation attendue",fmt(date)+" · "+money(cents),[["Vérifier",()=>editFinanceContributionOccurrence(a,card)]]);
    else if(s)row("Affectation manquante","La prévision par compte est incomplète.",[["Vérifier",()=>editFinanceSchedule(s)]]);
    else row("Prévision incertaine",card.source==="old"?"Aucun contrôle récent depuis plus de 90 jours.":"Solde absent ou daté dans le futur.");
  }
  if(kind==="repeat"){
    row(card.row.observations.length+" opérations similaires",money(cents)+" par mois estimés",[
      ["Programmer cette dépense",()=>editFinanceSchedule(null,card.row)],["Ignorer",async()=>{
        await saveCreditPrefs({ignored:[...(creditPrefs().ignored||[]),card.key]});closeModal();refreshApp();
      }]]);
    for(const item of card.row.observations)row(fmt(item.posted),money(budgetCents(item.montant)),[["Voir",()=>showBalanceExpense(item)]]);
  }
  if(kind==="limit"){
    row("Objectif · "+money(card.limit),money(card.total)+" hors exceptionnelles · dépassement "+money(cents));
    const categories=new Map();
    for(const item of card.rows){
      const key=item.categorie||"Autre";
      categories.set(key,(categories.get(key)||0)+balanceExpenseTotal([item]));
    }
    for(const [name,value] of [...categories].sort((a,b)=>b[1]-a[1]))row(name,money(value));
    for(const item of card.rows){
      const source=window.depensesDetail.find(r=>sameFinanceId(r.id,item.id));
      const rule=financeSchedules().find(r=>sameFinanceId(r.id,item.id));
      row(item.nom,money(balanceExpenseTotal([item])),[["Voir",()=>source?showBalanceExpense(source):rule?showBalanceRecurringExpense(rule):openExpenseCalendar(item.date)]]);
    }
  }
  if(a){
    const joint=financeJoint(a);
    const focus=id=>{showFinanceJoint(a);document.getElementById(id)?.scrollIntoView()};
    row(a.nom,a.solde==null?"Solde inconnu":money(budgetCents(a.solde))+" au "+fmt(a.date),[
      [joint?"Compte commun":"Voir le compte",()=>joint?showFinanceJoint(a):[...document.querySelectorAll(".balance-bank-card")].find(el=>el.dataset.account===String(a.id))?.querySelector("button").click()],
      ["Vérifier le solde",()=>a.solde==null?editFinanceAccount(a):showFinanceStatement(a)],
      ...(joint?[["Participations",()=>focus("joint-contributions")],["Prélèvements",()=>focus("joint-charges")]]:[])]);
  }
  creditAction(document.querySelector("#modalContent"),"Retour à Balance Intelligence",back);
}
