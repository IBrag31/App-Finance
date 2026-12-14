"use strict";

const financeCreditTypes = {immobilier:"Crédit immobilier",travaux:"Prêt travaux",auto:"Crédit automobile",moto:"Crédit moto",
  smartphone:"Financement smartphone",informatique:"Financement informatique",fractionne:"Paiement en plusieurs fois",
  personnel:"Prêt personnel",autre:"Autre financement"};

function financeCreditEnd(start,count,day = Number(start.slice(8))) {
  if (!Number.isInteger(count) || count < 1 || count > 1200) throw Error("Indiquez de 1 à 1 200 mensualités.");
  const date = new Date(start.slice(0,7) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + count - 1);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) throw Error("Vérifiez la date de début.");
  const month = budgetMonth(date.toISOString());
  return budgetOccurrenceDate({date:start,jour:day,frequence:"mensuelle"},month);
}

function budgetCreditConfirmed(event,today) {
  const data = event.schedule.financement;
  if (!data || event.excluded) return false;
  const baseline = data.reprise;
  if (data.confirmations?.[event.original] && data.confirmations[event.original] <= today) return true;
  if (!baseline || baseline.date > today || event.date > baseline.date || !baseline.nombre) return false;
  const [year,month] = event.original.split("-").map(Number);
  const [startYear,startMonth] = event.schedule.date.split("-").map(Number);
  return (year - startYear) * 12 + month - startMonth < baseline.nombre;
}

function budgetCreditDetails(schedule, expenses, today, dateOf) {
  const limits = [schedule.date, schedule.fin || schedule.date,
    ...Object.values(schedule.exceptions || {}).map(change => change.date)].sort();
  const linked = new Map(expenses.filter(row => dateOf(row) && row.rapprochement).map(row => [row.rapprochement, row]));
  const contract = schedule.financement;
  const closed = Boolean(contract?.cloture && contract.cloture.date <= today);
  // Les échéances après la clôture restent visibles dans le contrat et sortent des prévisions.
  const source = closed ? {...schedule,arret:null} : schedule;
  const occurrences = budgetOccurrences([source], limits[0], limits.at(-1), [], () => "");
  const installments = occurrences.sort((a,b) => a.original.localeCompare(b.original)).map((event,index) => {
    const transaction = linked.get(event.key);
    const paid = Boolean(transaction && dateOf(transaction) <= today) || budgetCreditConfirmed(event,today);
    return {...event, number:index+1, transaction, paid, overdue:!closed && !event.excluded && !paid && event.date < today};
  });
  const pending = installments.filter(item => !item.excluded && !item.paid).sort((a,b) => a.date.localeCompare(b.date));
  const total = contract?.nombre ?? installments.length;
  const paid = installments.filter(item => item.paid).length;
  return {installments, total, paid, closed, remaining:closed ? 0 : Math.max(0,total-paid),
    percent:closed ? 100 : total ? Math.min(100,paid/total*100) : 0,
    final:installments.filter(item => !item.excluded).map(item => item.date).sort().at(-1),
    overdue:pending.filter(item => item.overdue).length,next:closed ? undefined : pending[0],
    nextDue:closed ? undefined : pending.find(item => item.date >= today),
    openCents:closed ? 0 : pending.reduce((total,item) => total + item.cents,0)};
}

function financeCreditMonthly(schedule,date) {
  const revision = Object.keys(schedule.revisions || {}).sort().findLast(day => day <= date);
  return budgetCents(revision ? schedule.revisions[revision].montant : schedule.montant);
}

function financeCreditRelease(items, today, scope = "personal") {
  const dates = new Map();
  for (const {schedule,details} of items) {
    if (details.closed || !details.final || details.final < today) continue;
    const date = budgetDateOffset(details.final,1);
    if (scope === "joint" && !schedule.commun) continue;
    const cents = financeCreditMonthly(schedule,details.final);
    const value = scope === "personal" ? budgetPersonal(cents,budgetExpenseShare(schedule)) : cents;
    if (value > 0) dates.set(date,(dates.get(date) || 0) + value);
  }
  let cumulative = 0;
  return [...dates].sort(([a],[b]) => a.localeCompare(b)).map(([date,cents]) => ({date,cents,cumulative:cumulative += cents}));
}

function validateFinanceCredit(schedule) {
  const data = schedule.financement;
  if (data == null) return;
  if (budgetKind(schedule) !== "credit" || budgetFrequency(schedule) !== "mensuelle" ||
    !Object.hasOwn(financeCreditTypes,data.type) || !Number.isInteger(data.nombre) ||
    !validDateFinance(schedule.date) || financeCreditEnd(schedule.date,data.nombre,schedule.jour || Number(schedule.date.slice(8))) !== schedule.fin ||
    schedule.moisExclus?.length || schedule.mensualisation) {
    throw Error("Vérifiez la durée et la date de fin du financement. Reportez un paiement depuis l’échéancier.");
  }
  const baseline = data.reprise;
  if (!baseline || !Number.isInteger(baseline.nombre) || baseline.nombre < 0 || baseline.nombre > data.nombre ||
    (baseline.nombre && (!validDateFinance(baseline.date) ||
      financeCreditEnd(schedule.date,baseline.nombre,schedule.jour || Number(schedule.date.slice(8))) > baseline.date))) {
    throw Error("La date de référence doit couvrir les mensualités déjà payées.");
  }
  for (const amount of ["capital","restant","taux","taeg","assurance","derniere"]) {
    if (data[amount] != null && (typeof data[amount] !== "number" || !Number.isFinite(data[amount]) ||
      data[amount] < 0 || amount === "derniere" && data[amount] === 0)) throw Error("Vérifiez les montants du financement.");
  }
  if (data.restant != null && !validDateFinance(data.dateRestant)) throw Error("Date du capital restant dû requise.");
  if (data.cloture && (!validDateFinance(data.cloture.date) || !["termine","anticipe"].includes(data.cloture.motif) ||
    schedule.arret !== budgetDateOffset(data.cloture.date,1))) throw Error("Clôture du financement invalide.");
  if (data.confirmations != null && (typeof data.confirmations !== "object" || Array.isArray(data.confirmations) ||
    Object.entries(data.confirmations).some(([original,date]) => !validDateFinance(original) || !validDateFinance(date) ||
      !budgetScheduleHasDate(schedule,original)))) throw Error("Confirmation de mensualité invalide.");
}

function budgetInsights({accounts, projections, financings, events, posted}) {
  const insights = [];
  for (const account of accounts) {
    const projection = projections.get(String(account.id));
    if (!projection) continue;
    if (projection.risk) insights.push({kind: "overdraft", name: account.nom, date: projection.risk});
    if (projection.monthly?.free < 0) insights.push({kind: "budget", name: account.nom, cents: projection.monthly.free});
  }
  for (const {schedule, details} of financings) {
    if (details.overdue) insights.push({kind: "installments", name: schedule.nom, count: details.overdue});
  }
  for (const event of events) {
    if (event.nature !== "variable") continue;
    const transaction = posted.get(event.key);
    if (!transaction) continue;
    const difference = budgetCents(transaction.montant) - event.cents;
    if (difference > 0) insights.push({kind: "variance", name: event.schedule.nom, cents: difference});
  }
  return insights;
}

function financeCreditFields(schedule) {
  const data = schedule?.financement;
  const inferred = schedule && budgetKind(schedule) === "credit"
    ? budgetCreditDetails(schedule,[],getDateAujourdhui(),financeDate).total : "";
  const number = (name,label,value,step = ".01") =>
    `<label>${label} <input class="modal-input" name="${name}" type="number" min="0" step="${step}" value="${escapeFinance(value)}"></label>`;
  return `<label>Type de financement <select class="modal-input" name="creditType">${Object.entries(financeCreditTypes).map(([id,label]) =>
    `<option value="${id}" ${id === (data?.type || "autre") ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    ${creditGroupField(schedule)}
    ${number("creditTotal","Nombre total de mensualités",data?.nombre ?? inferred,"1")}
    ${number("creditPaid","Mensualités déjà payées à la reprise",data?.reprise?.nombre ?? 0,"1")}
    <label>Date de référence de la reprise <input class="modal-input" name="creditRef" type="date" value="${escapeFinance(data?.reprise?.date || getDateAujourdhui())}"></label>
    <details><summary>Détails du contrat</summary>
      <label>Organisme prêteur <input class="modal-input" maxlength="120" name="creditLender" value="${escapeFinance(data?.organisme)}"></label>
      ${number("creditPrincipal","Capital initial (€)",data?.capital)}
      ${number("creditBalance","Capital restant dû (€)",data?.restant)}
      <label>Date du capital restant dû <input class="modal-input" name="creditBalanceDate" type="date" value="${escapeFinance(data?.dateRestant)}"></label>
      ${number("creditInterest","Taux d’intérêt (%)",data?.taux,".001")}
      ${number("creditAPR","TAEG (%)",data?.taeg,".001")}
      ${number("creditInsurance","Assurance mensuelle (€)",data?.assurance)}
      ${number("creditLast","Dernière mensualité (€)",data?.derniere)}
      <label>Notes <textarea class="modal-input" name="creditNotes" maxlength="2000">${escapeFinance(data?.notes)}</textarea></label>
    </details>`;
}

function configureFinanceCredit(schedule,data) {
  const previous = schedule.financement;
  const amount = field => data.get(field) === "" ? null : Number(data.get(field));
  const nombre = amount("creditTotal");
  const fin = financeCreditEnd(schedule.date,nombre,schedule.jour || Number(schedule.date.slice(8)));
  if (schedule.fin && schedule.fin !== fin) throw Error("La date de fin ne correspond pas au nombre de mensualités. Dernière mensualité calculée le " + balanceFormatDate(fin) + ".");
  const reprise = {nombre:amount("creditPaid") ?? 0,date:data.get("creditRef")};
  if (reprise.nombre && reprise.date > getDateAujourdhui()) throw Error("Choisissez une date de reprise au plus tard aujourd’hui.");
  return {...schedule,fin,financement:{...previous,nombre,reprise,type:data.get("creditType"),
    organisme:data.get("creditLender").trim(),capital:amount("creditPrincipal"),restant:amount("creditBalance"),
    dateRestant:data.get("creditBalanceDate"),taux:amount("creditInterest"),taeg:amount("creditAPR"),
    assurance:amount("creditInsurance"),derniere:amount("creditLast"),notes:data.get("creditNotes").trim()}};
}

function editFinanceCredit(schedule) {
  const expense = window.depensesDetail.find(row => sameFinanceId(row.id,schedule.referenceBudgetId));
  if (expense) { openExpenseEditor(expense,{onSaved:() => showFinanceCreditDetails(financeSchedules().find(row => sameFinanceId(row.id,schedule.id)))}); return; }
  const details = budgetCreditDetails(schedule,window.depensesDetail,getDateAujourdhui(),financeDate);
  financePlannerForm("Modifier le financement", `
    <label>Nom <input class="modal-input" name="nom" required value="${escapeFinance(schedule.nom)}"></label>
    <label>Mensualité (€) <input class="modal-input" name="montant" required type="number" min=".01" step=".01" value="${schedule.montant}"></label>
    <label>Fin contractuelle <input class="modal-input" name="fin" type="date" value="${escapeFinance(schedule.fin)}"></label>
    ${financeCreditFields(schedule)}`, async data => {
    const current = financeSchedules().find(row => sameFinanceId(row.id,schedule.id));
    if (!current) throw Error("Ce financement a changé.");
    const updated = configureFinanceCredit({...current,nom:data.get("nom").trim(),montant:Number(data.get("montant")),
      fin:data.get("fin")},data);
    if (details.installments.some(row => row.paid && !budgetScheduleHasDate(updated,row.original))) throw Error("La modification retirerait une mensualité payée.");
    validateBudgetSchedule(updated);
    await writeFinanceCredit(updated,groupPatch(updated,data));
    return () => showFinanceCreditDetails(updated);
  });
}

function writeFinanceCredit(schedule,patch={}) {
  return financeStore.write({...patch,finance_echeances:JSON.stringify(financeSchedules().map(row => sameFinanceId(row.id,schedule.id) ? schedule : row))},Boolean(patch.finance_groupes && !financeStore.getItem("finance_groupes")));
}

function openFinanceCreditCreation() {
  openModal("Ajouter un financement",'<ul id="finance-credit-source" class="finance-list"></ul>');
  const list = document.getElementById("finance-credit-source");
  plannerRowFinance(list,"Créer un groupe","",[["Créer un groupe",()=>editCreditGroup()]]);
  plannerRowFinance(list,"Ajouter un financement","",[["Créer",() => openExpenseEditor(null,{financing:true})]]);
  plannerRowFinance(list,"Paramétrage avancé","",[["Échéancier seul",() => editFinanceSchedule(null,null,"credit")]]);
  for (const row of financeExternal(window.depensesDetail).filter(item => financeBudgetReference(item) || financeDate(item) && !item.rapprochement)) {
    const rules = financeSchedules().filter(rule => sameFinanceId(rule.referenceBudgetId,row.id));
    if (rules.some(rule => budgetKind(rule) === "credit")) continue;
    plannerRowFinance(list,row.nom,"",[["Associer",() => openExpenseEditor(row,{financing:true})]]);
  }
}

async function confirmFinanceCreditPayment(schedule,item) {
  if (!confirm("Marquer cette mensualité comme payée ? Cette action ne crée pas de débit bancaire.")) return;
  const today = getDateAujourdhui();
  try {
    const current = financeSchedules().find(row => sameFinanceId(row.id,schedule.id));
    if (!current || item.date > today || item.excluded || current.financement?.cloture) throw Error("Ce paiement ne peut pas être confirmé.");
    if (!current.financement) throw Error("Renseignez le nombre de mensualités dans la fiche du financement.");
    const updated = {...current,financement:{...current.financement,
      confirmations:{...current.financement.confirmations,[item.original]:today}}};
    validateBudgetSchedule(updated);
    await writeFinanceCredit(updated);
    refreshApp();
    showFinanceCredit(updated);
  } catch (error) { showToast(error.message); }
}

function closeFinanceCredit(schedule,early) {
  const today = getDateAujourdhui();
  financePlannerForm(early ? "Déclarer un remboursement anticipé" : "Terminer le financement", `
    <label>Date <input class="modal-input" name="date" type="date" max="${today}" value="${today}" required></label>
    <label><input name="confirm" type="checkbox" required> Confirmer l’arrêt des prochaines mensualités</label>`,
  async data => {
    const original = financeSchedules().find(row => sameFinanceId(row.id,schedule.id));
    if (!original?.financement || original.financement.cloture) throw Error("Vérifiez les paramètres de ce financement.");
    const date = data.get("date");
    if (!data.has("confirm") || !validDateFinance(date) || date > today || date < original.date) throw Error("Date de clôture invalide.");
    const updated = {...original,arret:budgetDateOffset(date,1),financement:{...original.financement,
      cloture:{date,motif:early ? "anticipe" : "termine"}}};
    validateBudgetSchedule(updated);
    await writeFinanceCredit(updated);
    return () => showFinanceCreditDetails(updated);
  });
}

function showFinanceCreditDetails(schedule) {
  const today = getDateAujourdhui();
  const details = budgetCreditDetails(schedule,window.depensesDetail,today,financeDate);
  const data = schedule.financement;
  const account = financeAccounts().find(row => sameFinanceId(row.id,schedule.compteId));
  const expense = window.depensesDetail.find(row => sameFinanceId(row.id,schedule.referenceBudgetId));
  openModal(schedule.nom,'<div id="finance-credit-primary" class="balance-action-grid"></div><ul id="finance-credit-detail" class="finance-list"></ul>');
  const list = document.getElementById("finance-credit-detail");
  const euroValue = value => value == null ? "Non renseigné" : balanceMoney(budgetCents(value));
  for (const [label,value] of [
    ["Mensualité",balanceMoney(financeCreditMonthly(schedule,today))],["Compte débité",account?.nom || "Sans compte"],
    ...(schedule.commun ? [["Ma part",balanceMoney(budgetPersonal(financeCreditMonthly(schedule,today),budgetExpenseShare(schedule)))]] : []),
    ["Premier prélèvement",balanceFormatDate(schedule.date)],["Prochain prélèvement",details.nextDue ? balanceFormatDate(details.nextDue.date) : "—"],
    ["Dernière mensualité",balanceFormatDate(details.final)],["Progression",details.paid + " / " + details.total + " payées · " + financeCreditPercent(details.percent)],
    ["Mensualités restantes",String(details.remaining)],["Total restant à verser",balanceMoney(details.openCents)],
    ["Capital restant dû",euroValue(data?.restant) + (data?.dateRestant && data.restant != null ? " · " + balanceFormatDate(data.dateRestant) : "")],
    ...(data?.capital > 0 && data.restant != null && data.restant <= data.capital ? [["Capital remboursé",financeCreditPercent((1 - data.restant/data.capital)*100)]] : []),
    ...(data?.organisme ? [["Organisme prêteur",data.organisme]] : []),
    ...(data?.cloture ? [["Statut",(data.cloture.motif === "anticipe" ? "Remboursement anticipé déclaré" : "Clôture confirmée") + " · " + balanceFormatDate(data.cloture.date)]] : [])
  ]) plannerRowFinance(list,label,value,[]);
  for (const [label,action] of [["Échéancier",() => showFinanceCredit(schedule)],["Modifier",() => editFinanceCredit(schedule)]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "balance-button";
    button.textContent = label;
    button.onclick = action;
    document.getElementById("finance-credit-primary").append(button);
  }
  const more = [];
  if (details.next && details.next.date <= today) more.push(["Confirmer un paiement",() => confirmFinanceCreditPayment(schedule,details.next)]);
  if (details.next) more.push(["Modifier une échéance",() => editFinanceOccurrence(details.next)]);
  if (!details.closed && data) more.push(["Enregistrer un remboursement anticipé",() => closeFinanceCredit(schedule,true)],
    ["Terminer le financement",() => closeFinanceCredit(schedule,false)]);
  if (expense) more.push(["Voir la dépense associée",() => showBalanceExpense(expense)]);
  if (more.length) plannerRowFinance(list,"Autres actions","",more);
}

const financeCreditPercent = value => value.toLocaleString("fr-FR",{maximumFractionDigits:2}) + " %";

function showFinanceCredit(schedule) {
  const today = getDateAujourdhui();
  const details = budgetCreditDetails(schedule,window.depensesDetail,today,financeDate);
  openModal("Échéancier · " + schedule.nom,
    '<p id="finance-credit-summary"></p><label>Année <select id="finance-credit-year" class="modal-input"></select></label><ul id="finance-credit-installments" class="finance-list"></ul>');
  document.getElementById("finance-credit-summary").textContent =
    details.paid + " / " + details.total + " payées · " + details.remaining + " restantes";
  const list = document.getElementById("finance-credit-installments");
  const year = document.getElementById("finance-credit-year");
  for (const value of [...new Set(details.installments.map(item => item.date.slice(0,4)))]) year.add(new Option(value,value));
  if (details.next) year.value = details.next.date.slice(0,4);
  const render = () => {
    list.replaceChildren();
    for (const item of details.installments.filter(row => row.date.startsWith(year.value))) {
      const actions = item.transaction ? [["Annuler le lien",() => linkFinanceTransaction(item.transaction,"")]] : [];
      if (!item.transaction && !item.excluded) actions.push(["Rapprocher",() => showFinanceReconciliation({...schedule,compteId:item.compteId},item.date,item.original,item.cents)]);
      if (!item.paid && !details.closed && !item.excluded) {
        actions.push(["Cette échéance",() => editFinanceOccurrence(item)]);
        if (schedule.financement && item.date <= today) actions.push(["Confirmer",() => confirmFinanceCreditPayment(schedule,item)]);
      }
      const state = item.paid ? "Payée" : item.excluded ? "Annulée" : details.closed ? "Clôturée" :
        item.date !== item.original ? "Reportée" : item.overdue ? "À vérifier" : "À venir";
      const cents = item.transaction ? budgetCents(item.transaction.montant) : item.cents;
      plannerRowFinance(list,item.number + ". " + balanceFormatDate(item.date),balanceMoney(cents) + " · " + state,actions);
    }
  };
  year.onchange = render;
  render();
}

function renderFinanceRelease(node,steps,today,end) {
  node.replaceChildren();
  if (!steps.length) { node.textContent = "Aucune fin sur cette période."; return; }
  if (balanceState.masked) { node.textContent = "Montants masqués."; return; }
  const last = steps.at(-1), max = last.cumulative;
  const duration = Math.max(1,Date.parse(end) - Date.parse(today));
  const x = date => 8 + 284 * Math.max(0,Date.parse(date)-Date.parse(today))/duration;
  const y = cents => 105 - 90 * cents / max;
  const path = "M 8 105 " + steps.map(step => "H " + x(step.date) + " V " + y(step.cumulative)).join(" ") + " H 292";
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 300 116");
  svg.setAttribute("aria-hidden","true");
  const curve = document.createElementNS(svg.namespaceURI,"path");
  curve.setAttribute("d",path);
  svg.append(curve);
  node.append(svg);
  const list = document.createElement("ul");
  list.className = "finance-list balance-release-steps";
  for (const step of steps) plannerRowFinance(list,balanceFormatDate(step.date),balanceMoney(step.cumulative) + " / mois",[]);
  node.append(list);
  const annual = document.createElement("p");
  annual.textContent = "Équivalent annuel après ces fins · " + balanceMoney(max * 12);
  node.append(annual);
}

function renderFinanceCredits(schedules,accounts,expenses,today) {
  const list = document.getElementById("finance-credits"), completed = document.getElementById("finance-credits-completed");
  const items = schedules.filter(schedule => budgetKind(schedule) === "credit").map(schedule =>
    ({schedule,details:budgetCreditDetails(schedule,expenses,today,financeDate)}));
  const scope = document.getElementById("finance-credits-scope"), horizon = document.getElementById("finance-credit-horizon");
  const render = () => {
    list.replaceChildren();
    completed.replaceChildren();
    const filtered = items.filter(({schedule}) => scope.value !== "joint" || schedule.commun ||
      financeJoint(accounts.find(account => sameFinanceId(account.id,schedule.compteId))));
    const remaining = filtered.filter(({details}) => !details.closed && details.remaining > 0);
    const active = remaining.filter(({details}) => details.final >= today);
    const share = (schedule,cents) => scope.value === "personal" ? budgetPersonal(cents,budgetExpenseShare(schedule)) : cents;
    const monthly = active.reduce((sum,{schedule}) => sum + share(schedule,financeCreditMonthly(schedule,today)),0);
    const open = remaining.reduce((sum,{schedule,details}) => sum + share(schedule,details.openCents),0);
    const steps = financeCreditRelease(filtered,today,scope.value === "joint" ? "all" : scope.value);
    const next = steps[0];
    setText("finance-credits-totals",active.length + " en cours · " + balanceMoney(monthly) + " / mois");
    setText("finance-credits-open","Échéances restantes connues · " + balanceMoney(open));
    setText("finance-credits-next",next ? "Prochaine fin · " + balanceFormatDate(budgetDateOffset(next.date,-1)) + " · " + balanceMoney(next.cents) + " / mois libérés" : "");
    const horizons = {"12":12,"24":24,"60":60};
    const months = horizons[horizon.value];
    const end = months ? financeCreditEnd(today,months+1) : steps.at(-1)?.date || today;
    renderFinanceRelease(document.getElementById("finance-credit-release"),steps.filter(step => step.date <= end),today,end);
    for (const {schedule, details} of filtered) {
      const finished = details.closed || details.total > 0 && details.paid === details.total;
      const card = document.createElement("li"), button = document.createElement("button");
      button.type = "button";
      button.className = "balance-credit-card balance-button";
      button.innerHTML = balanceIcon(({immobilier:"home",travaux:"tools",auto:"car",smartphone:"device",informatique:"device"})[schedule.financement?.type] || "credit") +
        '<strong></strong><span></span><progress max="100" aria-label="Mensualités payées"></progress><small></small>';
      button.querySelector("strong").textContent = schedule.nom;
      button.querySelector("span").textContent = balanceMoney(share(schedule,financeCreditMonthly(schedule,today))) + " / mois";
      button.querySelector("progress").value = details.percent;
      button.querySelector("small").textContent = details.paid + " / " + details.total + " payées · " + financeCreditPercent(details.percent) +
        " · " + details.remaining + " restantes" + (details.final ? " · Dernière le " + balanceFormatDate(details.final) : "") +
        (details.overdue ? " · À vérifier" : "");
      button.onclick = () => showFinanceCreditDetails(schedule);
      card.append(button);
      (finished ? completed : list).append(card);
    }
    if (!list.children.length) plannerRowFinance(list,"Aucun financement ouvert","",[]);
    if (!completed.children.length) plannerRowFinance(completed,"Aucun financement terminé","",[]);
  };
  scope.onchange = horizon.onchange = render;
  render();
  const personal = items.filter(({details}) => !details.closed && details.remaining > 0 && details.final >= today);
  const monthly = personal.reduce((sum,{schedule}) => sum + budgetPersonal(financeCreditMonthly(schedule,today),budgetExpenseShare(schedule)),0);
  const next = financeCreditRelease(personal,today)[0];
  setText("finance-credit-shortcut",personal.length + " en cours · " + balanceMoney(monthly) + " / mois" +
    (next ? " · Prochain gain " + balanceMoney(next.cents) + " / mois" : ""));
  return items;
}

function renderFinanceIntelligence(insights) {
  const list = document.getElementById("finance-insights");
  list.replaceChildren();
  const money = cents => euro(cents / 100);
  if (!insights.length) plannerRowFinance(list, "Aucune alerte calculée", "", []);
  for (const insight of insights) {
    const details = {
      foyer: () => insight.message,
      overdraft: () => "Risque de découvert le " + balanceFormatDate(insight.date),
      budget: () => "Budget libre du mois négatif de " + money(-insight.cents),
      installments: () => insight.count + " échéance(s) passée(s) à vérifier dans Crédits & Financements",
      variance: () => "Débit supérieur à la prévision de " + money(insight.cents)
    };
    plannerRowFinance(list, insight.name, details[insight.kind](), []);
    list.lastElementChild.dataset.insight = insight.kind;
  }
}
