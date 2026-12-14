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
    const total=selected().reduce((sum,s)=>{
      const d=budgetCreditDetails(s,window.depensesDetail,today,financeDate);
      return sum+(d.remaining && d.final>=today?financeCreditMonthly(s,today):0);
    },0);
    form.querySelector("output").textContent=selected().length+" sélectionné(s) · "+balanceMoney(total)+" / mois";
  };
  form.onchange();
  const buttons=form.querySelectorAll("button");
  if (!group) buttons[0].textContent="Créer le groupe";
  else {
    buttons[0].onclick=()=>{form.querySelectorAll("[name=member]").forEach(box=>box.checked=false);form.onchange()};
    buttons[1].onclick=async()=>{
      if (!confirm("Supprimer le groupe et conserver ses financements ?")) return;
      await financeStore.write({finance_groupes:JSON.stringify(groups.filter(g=>g.id!==group.id))});
      closeModal();refreshApp();
    };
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
