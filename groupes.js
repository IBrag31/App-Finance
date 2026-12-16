"use strict";

const creditGroups = () => JSON.parse(financeStore.getItem("finance_groupes") || "[]");
const creditPrefs = () => JSON.parse(financeStore.getItem("finance_classement") || "[]")[0] || {id:financeId(),order:[]};
const creditSpace = rule => rule.commun || financeJoint(financeAccounts().find(a => sameFinanceId(a.id,rule.compteId)) || {}) ? "commun" : "personnel";
const groupIcons = {home:"Maison",car:"Véhicule",device:"Appareil",tools:"Travaux",credit:"Crédit"};

function assignGroup(groups,group,ids) {
  const now = new Date().toISOString();
  const result = groups.map(old => {
    const members = old.members.filter(id => !ids.includes(id));
    return members.length === old.members.length ? old : {...old,members,modified:now};
  });
  if (group) {
    const index = result.findIndex(row => row.id === group.id);
    result[index < 0 ? result.length : index] = {id:financeId(),created:now,position:groups.length,
      ...group,members:ids,modified:now};
  }
  return result;
}

function editCreditGroup(group) {
  const groups = creditGroups();
  const rules = financeSchedules().filter(s => budgetKind(s)==="credit");
  financePlannerForm(group ? "Gérer le groupe" : "Créer un groupe",`
    <label>Nom du groupe<input required maxlength="70" class="modal-input" name="nom" value="${escapeFinance(group?.nom)}"></label>
    <label>Icône<select class="modal-input" name="icon">${Object.entries(groupIcons).map(([key,label]) =>
      `<option value="${key}" ${key===group?.icon?"selected":""}>${label}</option>`).join("")}</select></label>
    <fieldset><legend>Financements du même espace</legend>${rules.map((s,i)=>{
      const owner = groups.find(g=>g.members.includes(String(s.id)));
      return `<label><input type="checkbox" name="member" value="${i}" ${owner && owner.id===group?.id?"checked":""}>
        ${escapeFinance(s.nom)} · ${creditSpace(s)} ${owner && owner.id!==group?.id?"· déplacer depuis "+escapeFinance(owner.nom):""}</label>`;
    }).join("")}</fieldset><output></output>
    ${group?'<button type="button" class="balance-button">Dissocier tout</button><button type="button" class="balance-button">Supprimer uniquement le groupe</button>':""}`,async data=>{
    const chosen = selected();
    const ids = chosen.map(s=>String(s.id));
    if (!data.get("nom").trim() || (!group && !ids.length) || chosen.some(s=>creditSpace(s)!==(group?.space || creditSpace(chosen[0]))))
      throw Error("Indiquez un nom et sélectionnez des financements du même espace.");
    ids.sort((a,b)=>rank(group?.members||[],a)-rank(group?.members||[],b));
    await financeStore.write({finance_groupes:JSON.stringify(assignGroup(groups,{...group,nom:data.get("nom").trim(),
      space:group?.space || creditSpace(chosen[0]),icon:data.get("icon")},ids))},!financeStore.getItem("finance_groupes"));
  });
  const form=document.querySelector("#finance-planner-form");
  const selected=()=>new FormData(form).getAll("member").map(i=>rules[i]);
  form.onchange=()=>{
    const today=getDateAujourdhui();
    let partial=false;
    const total=selected().reduce((sum,s)=>{
      const d=budgetCreditDetails(s,window.depensesDetail,today,financeDate);
      if(d.remaining && financeCreditMonthly(s,today)==null)partial=true;
      return sum+(d.remaining && d.final>=today?financeCreditMonthly(s,today):0);
    },0);
    form.querySelector("output").textContent=selected().length+" sélectionné(s) · "+balanceMoney(total)+" / mois"+(partial?" (partiel)":"");
  };
  form.onchange();
  const buttons=form.querySelectorAll("button");
  if (!group) buttons[0].textContent="Créer le groupe";
  else {
    buttons[0].onclick=()=>{form.querySelectorAll("[name=member]").forEach(box=>box.checked=false);form.onchange()};
    buttons[1].onclick=()=>confirmBalanceDeletion({key:"finance_groupes",id:group.id,name:group.nom,
      label:"Supprimer uniquement le groupe",description:"Les financements, les paiements et les échéanciers restent enregistrés.",
      success:"Groupe supprimé. Vos financements sont conservés.",onCancel:()=>editCreditGroup(group)});
  }
}

function creditGroupField(rule) {
  return `<label>Groupe de financements<select class="modal-input" name="group" onchange="this.nextElementSibling.hidden=this.value!=='new'">
    <option value="">Aucun groupe</option>${creditGroups().map(g=>`<option value="${escapeFinance(g.id)}" ${g.members.includes(String(rule?.id))?"selected":""}>${escapeFinance(g.nom)} · ${g.space}</option>`).join("")}
    <option value="new">Créer un groupe</option></select><input name="groupName" hidden maxlength="70" placeholder="Nom du groupe"></label>`;
}

function groupPatch(rule,data) {
  const groups=creditGroups(), id=String(rule.id), target=data.get("group");
  const group=target==="new"?{nom:data.get("groupName").trim(),icon:"home",members:[],space:creditSpace(rule)}:groups.find(g=>g.id===target);
  if (target && (!group?.nom || group.space!==creditSpace(rule))) throw Error("Vérifiez le nom et l’espace du groupe.");
  if (group?.members.includes(id) || !target && !groups.some(g=>g.members.includes(id))) return {};
  return {finance_groupes:JSON.stringify(assignGroup(groups,group,group?[...group.members,id]:[id]))};
}

function rank(order,id) {
  const i=order.indexOf(id);
  return i<0?Infinity:i;
}

const creditSorts = {end:"Prochaine fin", "-end":"Fin la plus éloignée",cost:"Mensualité ↑","-cost":"Mensualité ↓",
  balance:"Capital restant ↑","-balance":"Capital restant ↓",open:"Mensualités restantes (€) ↑","-open":"Mensualités restantes (€) ↓",
  "-progress":"Capital remboursé (%) ↓",progress:"Capital remboursé (%) ↑",name:"Nom A–Z","-name":"Nom Z–A",manual:"Ordre personnalisé"};

function creditStats(items,today) {
  const active=items.filter(i=>!i.details.closed && i.details.remaining);
  const ends=active.map(i=>i.details.final).filter(d=>d>=today).sort();
  const sum=key=>{
    const values=items.map(i=>i.schedule.financement?.[key]).filter(x=>x!=null);
    return {value:values.length?values.reduce((a,v)=>a+budgetCents(v),0):null,partial:values.length!==items.length};
  };
  const principal=sum("capital"), remaining=sum("restant");
  const refs=[...new Set(items.map(i=>i.schedule.financement?.dateRestant))].filter(Boolean).sort();
  const balance=remaining.partial?null:remaining.value;
  const comparable=items.every(i=>i.schedule.financement?.dateRestant)&&balance!=null&&!principal.partial&&principal.value>0&&balance<=principal.value&&
    refs.length && refs[0]>=budgetDateOffset(today,-90)&&refs.at(-1)<=today&&refs[0]>=budgetDateOffset(refs.at(-1),-31);
  const incomplete=active.some(i=>i.details.incomplete);
  const rates=active.map(i=>i.details.final<today?0:financeCreditMonthly(i.schedule,today));
  const subtotal=rates.reduce((a,v)=>a+(v??0),0);
  return {principal,remaining,refs,balance,progress:comparable?100*(principal.value-balance)/principal.value:null,
    end:ends[0],last:active.length?(ends.length===active.length?ends.at(-1):null):items.map(i=>i.schedule.financement?.cloture?.date||i.details.final).sort().at(-1),active:active.length,subtotal,
    cost:rates.includes(null)?null:subtotal,part:active.reduce((a,i,n)=>a+budgetPersonal(rates[n]||0,budgetExpenseShare(i.schedule)),0),
    incomplete,open:incomplete?null:active.reduce((a,i)=>a+i.details.openCents,0)};
}

function compareCredits(mode,order) {
  const key=mode.replace(/^-/,"");
  return (a,b)=>{
    if (mode==="manual") return rank(order,a.id)-rank(order,b.id)||0;
    const x=a[key],y=b[key];
    if (x==null||y==null) return Number(x==null)-Number(y==null);
    return (mode.startsWith("-")?-1:1)*(typeof x==="string"?x.localeCompare(y,"fr",{sensitivity:"base"}):x-y);
  };
}

async function saveCreditPrefs(change) {
  await financeStore.write({finance_classement:JSON.stringify([{...creditPrefs(),...change}])});
}

function creditAction(node,label,action) {
  const button=document.createElement("button");
  button.type="button";button.className="balance-button";button.textContent=label;button.onclick=action;
  node.append(button);
  return button;
}

function creditMoveButtons(node,ids,id,save) {
  const i=ids.indexOf(id);
  const move=j=>{
    if (j<0||j>=ids.length||j===i) return;
    const next=[...ids]; next.splice(i,1); next.splice(j,0,id); return save(next);
  };
  const bar=document.createElement("div");bar.className="credit-tools";
  const handle=document.createElement("span");handle.textContent="⠿";handle.draggable=true;
  handle.ondragstart=e=>e.dataTransfer.setData("text/plain",id);
  node.ondragover=e=>e.preventDefault();
  node.ondrop=e=>{
    e.preventDefault();e.stopPropagation();
    const from=ids.indexOf(e.dataTransfer.getData("text/plain"));
    if(from<0)return;
    const next=[...ids];next.splice(from,1);next.splice(i,0,ids[from]);save(next);
  };
  bar.append(handle);
  creditAction(bar,"Monter",()=>move(i-1)).disabled=!i;
  creditAction(bar,"Descendre",()=>move(i+1)).disabled=i===ids.length-1;
  node.append(bar);
}

function creditGroupCard(node,entry,today,moving,render) {
  const {group,items,principal,remaining,progress,refs,active,subtotal,part,cost,end,last,open}=entry;
  const money=balanceMoney, date=d=>d?balanceFormatDate(d):"—";
  const amount=x=>x.value==null?"Indisponible":money(x.value)+(x.partial?" (partiel)":"");
  const partial=cost==null?" (partiel)":"";
  const box=document.createElement("details");
  box.className="credit-group";box.open=moving;
  box.innerHTML=`<summary>${balanceIcon(group.icon)} <strong>${escapeFinance(group.nom)}</strong>
    <small>${items.length} financements associés · ${active} actifs · ${items.length-active} terminés</small>
    <b>Mensualité globale · ${money(subtotal)}${partial}</b><span>Ma part · ${money(part)}${partial}</span>
    <span>Capital initial · ${amount(principal)}</span><span>Capital restant dû · ${amount(remaining)}</span>
    <small>${refs.map(date).join(" · ")}</small>
    ${progress==null?"Progression du capital indisponible":`<progress max="100" value="${progress}"></progress>Capital remboursé · ${money(principal.value-remaining.value)} · ${progress.toFixed(2).replace(".",",")}%`}
    <small>Prochaine fin · ${date(end)}<br>Fin complète · ${date(last)}</small>
    Voir les ${items.length} financements</summary>`;
  node.append(box);
  creditAction(box,"Gérer le groupe",()=>editCreditGroup(group));
  for (const {schedule:s,details:d} of items) {
    const row=document.createElement("div");box.append(row);
    creditAction(row,s.nom+" · "+d.paid+"/"+d.total+" payées · "+date(d.final),()=>showFinanceCreditDetails(s));
    if (moving) creditMoveButtons(row,group.members,String(s.id),async members=>{
      await financeStore.write({finance_groupes:JSON.stringify(creditGroups().map(g=>g.id===group.id?{...g,members,modified:new Date().toISOString()}:g))});
      render();
    });
  }
  const steps=financeCreditRelease(items,today,"all");
  const chart=document.createElement("div");
  box.insertAdjacentHTML("beforeend",`<h3>Évolution des mensualités</h3>
    <p>Mensualités restantes · ${open==null?"Partiel · "+money(items.reduce((v,i)=>v+i.details.openCents,0)):money(open)}</p>
    <p>Prochain changement · ${date(steps[0]?.date)}</p>`);
  box.append(chart);
  if(entry.incomplete){chart.textContent="Courbe indisponible · périodes à compléter.";return}
  renderFinanceRelease(chart,[{date:today,cumulative:subtotal},...steps.map(s=>({...s,cumulative:subtotal-s.cumulative}))],today,steps.at(-1)?.date||today,true);
}

function creditLayout(filtered,today,render) {
  const prefs=creditPrefs(), sort=document.querySelector("#credit-sort"), move=document.querySelector("#credit-move");
  if (!sort.options.length) for (const [id,label] of Object.entries(creditSorts)) sort.add(new Option(label,id));
  sort.value=prefs.mode||"end";
  const moving=move.dataset.active==="true";
  move.innerHTML=balanceIcon("reorder");
  move.setAttribute("aria-label",moving?"Terminer la réorganisation":"Réorganiser");
  move.setAttribute("aria-pressed",String(moving));
  sort.disabled=moving;
  move.onclick=async()=>{if(!moving)await saveCreditPrefs({mode:"manual"});move.dataset.active=String(!moving);render()};
  sort.onchange=async()=>{await saveCreditPrefs({mode:sort.value});render()};
  const entries=[], pool=new Map(filtered.map(i=>[String(i.schedule.id),i]));
  for (const group of creditGroups()) {
    if (document.querySelector("#finance-credits-scope").value==="joint" && group.space!=="commun") continue;
    const items=group.members.map(id=>pool.get(id)).filter(i=>i && creditSpace(i.schedule)===group.space);
    for(const i of items) pool.delete(String(i.schedule.id));
    entries.push({group,items,id:group.id,name:group.nom,...creditStats(items,today)});
  }
  for(const [id,item] of pool) entries.push({...item,id,name:item.schedule.nom,...creditStats([item],today)});
  entries.sort(compareCredits(sort.value,prefs.order));
  const controls=(node,entry)=>{
    if(!moving)return;
    const ids=entries.filter(e=>!!e.active===!!entry.active).map(e=>e.id);
    creditMoveButtons(node,ids,entry.id,async order=>{
      const full=[...order,...prefs.order.filter(id=>!order.includes(id))];
      await financeStore.write({finance_classement:JSON.stringify([{...creditPrefs(),order:full}]),
        finance_groupes:JSON.stringify(creditGroups().map(g=>full.includes(g.id)?{...g,position:full.indexOf(g.id),modified:new Date().toISOString()}:g))});
      render();
    });
  };
  return {entries,controls,moving};
}
