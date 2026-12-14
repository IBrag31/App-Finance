
// =========================
// CALCULS
// =========================

function calculTotalDepenses(){

  return financeExternal(window.depensesDetail).reduce(

    (sum, d) => {

      return sum + budgetExpenseAmount(d);

    },

    0

  );

}

// =========================
// TOTAL DEPENSES MOIS
// =========================

function calculTotalDepensesMois() {
  const rows = balanceExpenseRows({month:getMoisBudget()}).filter(row => !financeExpenseExceptional(row));
  return balanceExpenseTotal(rows) / 100;
}

// =========================
// RENDER PAGE
// =========================

function renderDepensesPage() {
  const month = getMoisBudget();
  for (const [id,kind] of [["depensesFixesPage","fixe"],["depensesVariablesPage","variable"],["depensesCBPage","CB"]]) {
    const target = document.getElementById(id);
    if (!target) continue;
    const list = document.createElement("ul");
    list.className = "finance-list";
    const rows = kind === "CB" ? balanceExpenseRows({month}).filter(financeLegacyCard) : balanceExpenseRows({month,kind});
    if (!rows.length) plannerRowFinance(list,"Aucune dépense pour ce mois","",[]);
    for (const row of rows) balanceOperationRow(list,{title:row.nom,date:financeDate(row) || financeExpensePeriod(row),
      amount:budgetExpenseAmount(row),icon:financeCategoryIcon(row.categorie),shared:row.commun,open:() => showBalanceExpense(row)});
    target.replaceChildren(list);
  }
}

const newExpenseFields = {amount:"depenseMontant",name:"depenseNom",kind:"typeDepense",category:"categorieDepense",
  common:"depenseCommune",share:"depenseQuotePart",shareBox:"depensePartChamps",shareTotal:"depensePartMontant"};
const editExpenseFields = {amount:"editDepenseMontant",name:"editDepenseNom",category:"editCategorie",
  common:"editDepenseCommune",share:"editDepenseQuotePart",shareBox:"editDepensePart",shareTotal:"editDepensePartMontant"};

function balanceExpenseFormFields(ids,row,kinds,nature,account = "") {
  const categories = [...new Set([row?.categorie,...getCategoriesFinance()])].filter(Boolean);
  return `<label>Intitulé <input id="${ids.name}" class="modal-input" value="${escapeFinance(row?.nom)}"></label>
    <label>Montant (€) <input id="${ids.amount}" class="modal-input balance-amount-input" type="number" step=".01" min=".01" inputmode="decimal" value="${escapeFinance(row?.montant)}"></label>
    <fieldset class="balance-expense-kind"><legend>Type</legend>
      <input type="hidden" id="${ids.kind}" value="${escapeFinance(nature)}">
      <div class="balance-action-grid">${kinds.map(([id,label]) => `<label class="balance-expense-choice">
        <input type="radio" name="balance-expense-kind" value="${escapeFinance(id)}" ${id === nature ? "checked" : ""}><span>${escapeFinance(label)}</span>
      </label>`).join("")}</div></fieldset>
    <label>Catégorie <select id="${ids.category}" class="modal-input">${row ? '<option value="">Sans catégorie</option>' : ""}
      ${categories.map(cat => `<option value="${escapeFinance(cat)}" ${cat === row?.categorie ? "selected" : ""}>${escapeFinance(balancePlainLabel(cat))}</option>`).join("")}</select></label>
    ${transactionFieldsFinance(row || (account ? {compteId:account,date:getDateAujourdhui()} : null),false)}
    <label><input id="${ids.common}" type="checkbox" ${row?.commun ? "checked" : ""}> Dépense commune</label>
    <div id="${ids.shareBox}" ${row?.commun ? "" : "hidden"}>
      <label>Ma part (%) <input id="${ids.share}" class="modal-input" type="number" step=".01" min="0" max="100" value="${row?.commun ? budgetExpenseShare(row) : 50}"></label>
      <p id="${ids.shareTotal}"></p>
    </div>`;
}

function bindBalanceExpenseKind(ids) {
  const field = document.getElementById(ids.kind);
  for (const option of document.querySelectorAll('input[name="balance-expense-kind"]')) {
    option.onchange = () => { if (option.checked) field.value = option.value; };
  }
}

function syncBalanceExpenseShare(ids) {
  const field = key => document.getElementById(ids[key]);
  field("shareBox").hidden = !field("common").checked;
  setText(ids.shareTotal, "Ma part · " + euro(Number(field("amount").value) * Number(field("share").value) / 100));
}

const expensePaymentMethods = {"":"Non renseigné",carte:"Carte bancaire",apple:"Apple Pay",prelevement:"Prélèvement",
  virement:"Virement",especes:"Espèces",cheque:"Chèque",autre:"Autre"};
const expensePaymentLabel = value => expensePaymentMethods[value] ?? value;

function expenseScheduleForm(rule) {
  const frequency = rule?.mensualisation ? "regularisation" : rule ? budgetFrequency(rule) : "mensuelle";
  const labels = {...budgetFrequencies,ponctuelle:"Une seule fois",mensuelle:"Tous les mois",
    trimestrielle:"Tous les trimestres",annuelle:"Tous les ans",regularisation:"Mensualisation avec régularisation"};
  return `<label><input id="depenseRepeter" type="checkbox" ${rule ? "checked" : ""}> Programmer le paiement</label>
    <div id="depenseRepetition">
      <label>Premier prélèvement <input id="depensePremierPaiement" type="date" class="modal-input" value="${escapeFinance(rule?.date)}"></label>
      <label>Récurrence <select id="depenseFrequence" class="modal-input">${Object.entries(labels).map(([id,label]) =>
        `<option value="${id}" ${id === frequency ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label>Dernier prélèvement <input id="depenseFin" type="date" class="modal-input" value="${escapeFinance(rule?.fin)}"></label>
      <div id="depenseRegularisation">
        <label>Date de régularisation <input id="depenseRegularisationDate" type="date" class="modal-input" value="${escapeFinance(rule?.regularisation?.date)}"></label>
        <label>Montant de régularisation (€) <input id="depenseRegularisationAmount" type="number" step=".01" min=".01" class="modal-input" value="${escapeFinance(rule?.regularisation?.montant)}"></label>
        <label><input id="depenseRegularisationConfirmed" type="checkbox" ${rule?.regularisation?.confirmee ? "checked" : ""}> Montant confirmé</label>
      </div>
    </div>
    <label><input id="expense-financing" type="checkbox" ${rule && budgetKind(rule) === "credit" ? "checked" : ""}> Cette dépense est un financement</label>
    <div id="expense-financing-fields">${financeCreditFields(rule)}</div>`;
}

function expenseScheduleOptions(rule) {
  const months = (name,selected) => budgetMonths.map((label,i) =>
    `<label class="balance-month-choice"><input type="checkbox" name="${name}" value="${i+1}" ${selected?.includes(i+1) ? "checked" : ""}> ${label}</label>`).join("");
  return `<details><summary>Paramètres des prélèvements</summary>
    <label>Jour du prélèvement <input id="depenseJour" class="modal-input" type="number" min="1" max="31" value="${rule?.jour || ""}"></label>
    <label><input id="depenseEstimation" type="checkbox" ${rule?.estimation === "historique" ? "checked" : ""}> Estimer d’après l’historique</label>
    <label><input id="depenseConfirmee" type="checkbox" ${rule?.confirmee ? "checked" : ""}> Montant confirmé</label>
    <label>Icône <select id="depenseIcone" class="modal-input"><option value="">Icône de la catégorie</option>${Object.entries(continuityIcons).map(([id,[label]]) =>
      `<option value="${id}" ${id === rule?.icone ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <fieldset id="depenseMoisActifs"><legend>Mois prélevés</legend>${months("depenseMoisActifs",rule?.moisActifs)}</fieldset>
    <fieldset><legend>Mois exclus chaque année</legend>${months("depenseMoisExclus",rule?.moisExclus)}</fieldset>
  </details>`;
}

function openAddDepense(compteId = "") {
  openExpenseEditor(null, {compteId:typeof compteId === "string" ? compteId : ""});
}

function modifierDepense(index, onSaved, program = false) {
  const row = window.depensesDetail[index];
  if (row) openExpenseEditor(row,{onSaved,program});
}

function openExpenseEditor(row, {compteId = "", onSaved, program = false, financing = false} = {}) {
  const today = getDateAujourdhui();
  const linkedRules = row ? financeSchedules().filter(item => sameFinanceId(item.referenceBudgetId,row.id)) : [];
  const rule = linkedRules.find(item => !balanceRecurringEnded(item)) || linkedRules.findLast(item => budgetKind(item) === "credit");
  const reference = row && financeBudgetReference(row);
  const classification = row ? balanceExpenseClass(row) : "variable";
  const kinds = [["fixe","Fixe"],["variable","Variable"]];
  if (classification === "unknown") kinds.push(["unknown","À classer"]);
  const ids = row ? {...editExpenseFields,kind:financeLegacyCard(row) ? "editDepenseNature" : "editTypeDepense"} : newExpenseFields;
  const payment = row?.carte || "";
  const fields = {...expensePaymentMethods};
  if (!Object.hasOwn(fields,payment)) fields[payment] = payment;
  openModal(row ? "Modifier la dépense" : "Nouvelle dépense", `<form class="balance-simple-expense" id="balance-expense-editor">
    ${balanceExpenseFormFields(ids,row ? {...row,compteId:rule && reference ? budgetOccurrenceAccount(rule,today) : row.compteId} : null,kinds,classification,compteId)}
    ${row ? "" : `<label><input id="depenseReference" type="checkbox"> Sans date de paiement</label>
      <label id="depenseStatutChamp">Paiement <select class="modal-input" id="depenseStatut"><option value="paye">Déjà payé</option><option value="prevu">À payer</option></select></label>`}
    ${expenseScheduleForm(rule)}
    <details><summary>Options supplémentaires</summary>
      <label>Moyen de paiement <select class="modal-input" id="editDepenseCarte">${Object.entries(fields).map(([id,label]) =>
        `<option value="${escapeFinance(id)}" ${id === payment ? "selected" : ""}>${escapeFinance(label)}</option>`).join("")}</select></label>
      ${row && !reference ? `<label>Mois de classement <input type="month" id="editDepenseMonth" class="modal-input" value="${escapeFinance(financeExpensePeriod(row))}"></label>` : ""}
      <label><input id="${row ? "editDepenseExceptionnelle" : "depenseExceptionnelle"}" type="checkbox" ${row && financeExpenseExceptional(row) ? "checked" : ""}> Dépense exceptionnelle</label>
      ${row ? "" : '<label id="expense-link-payment">Associer un prélèvement existant <select id="depenseEcheance" class="modal-input"></select></label>'}
      ${expenseScheduleOptions(rule)}
    </details>
    <button id="${row ? "btnSaveDepense" : "btnValidateDepense"}" class="action-btn-liquid">Enregistrer</button>
    <p data-operation-error role="alert"></p>
  </form>`);
  const el = id => document.getElementById(id);
  const form = el("balance-expense-editor"), bank = el("finance-transaction-account"), date = el("finance-transaction-date");
  const month = el("editDepenseMonth"), status = el("depenseStatut"), repeat = el("depenseRepeter");
  const noDate = el("depenseReference"), frequency = el("depenseFrequence"), credit = el("expense-financing");
  const first = el("depensePremierPaiement"), selector = el("depenseEcheance");
  if (repeat && (program || financing)) repeat.checked = true;
  if (credit && financing) credit.checked = true;
  if (credit) form.addEventListener("input",()=>{if(credit.checked)creditProgressPreview(form,rule)});
  if (first && !first.value && (program || financing)) first.value = row && !reference ? budgetDateOffset(today,1) : today;
  if (month) month.oninput = () => { month.dataset.changed = "true"; };
  bindBalanceExpenseKind(ids);
  const sync = () => {
    syncBalanceExpenseShare(ids);
    date.closest("label").hidden = Boolean(reference || noDate?.checked || (repeat?.checked && status?.value === "prevu"));
    if (!repeat) return;
    if (status) el("depenseStatutChamp").hidden = repeat.checked || noDate.checked;
    el("depenseRepetition").hidden = !repeat.checked;
    el("expense-financing-fields").hidden = !credit.checked;
    el(ids.amount).parentElement.firstChild.textContent=credit.checked?"Mensualité après différé (€) ":"Montant (€) ";
    const holder=credit.checked?form.querySelector(".credit-dates"):el("depenseRepetition");
    if (first.parentElement.parentElement!==holder) holder.prepend(first.parentElement,el("depenseFin").parentElement);
    el("depenseRegularisation").hidden = frequency.value !== "regularisation" || credit.checked;
    el("depenseMoisActifs").hidden = frequency.value !== "personnalisee";
    if (credit.checked) frequency.value = "mensuelle";
    frequency.disabled = credit.checked;
    if (selector) {
      const current = selector.value;
      selector.replaceChildren(new Option("Aucune échéance associée",""));
      el("expense-link-payment").hidden = Boolean(noDate.checked || status.value !== "paye");
      if (validDateFinance(date.value) && bank.value) {
        const schedules = financeSchedules().filter(item => !budgetIncome(budgetKind(item)));
        const used = new Set(window.depensesDetail.map(item => item.rapprochement));
        for (const event of budgetOccurrences(schedules,budgetDateOffset(date.value,-5),budgetDateOffset(date.value,5),[],financeLabel)) {
          if (!event.excluded && !used.has(event.key) && sameFinanceId(bank.value,event.compteId) &&
            (event.cents === budgetCents(el(ids.amount).value) || event.nature === "variable")) {
            selector.add(new Option(balanceFormatDate(event.date) + " · " + event.schedule.nom,event.key));
          }
        }
        if ([...selector.options].some(option => option.value === current)) selector.value = current;
      }
    }
  };
  if (repeat) repeat.onchange = () => {
    if (repeat.checked && !first.value) first.value = row && !reference ? budgetDateOffset(today,1) : date.value || today;
    if (!row) status.value = repeat.checked || date.value > today ? "prevu" : "paye";
    sync();
  };
  if (credit) credit.onchange = () => {
    if (credit.checked) {
      repeat.checked = true;
      repeat.onchange();
    }
    sync();
  };
  bank.onchange = () => {
    const group = financeHousehold(financeAccounts().find(item => sameFinanceId(item.id,bank.value)));
    const owner = group?.participants.find(person => person.id === group.proprietaireId);
    if (owner) el(ids.share).value = owner.part / 100;
    sync();
  };
  date.oninput = () => {
    if (status) status.value = date.value > today ? "prevu" : "paye";
    sync();
  };
  if (status) status.onchange = () => {
    if (status.value === "prevu") {
      repeat.checked = true;
      if (!first.value) first.value = date.value || today;
    }
    sync();
  };
  form.addEventListener("input",sync);
  sync();

  form.onsubmit = async event => {
    event.preventDefault();
    form.querySelector("[data-operation-error]").textContent = "";
    const button = form.querySelector('button[type="submit"],button:not([type])');
    button.disabled = true;
    try {
      const nom = el(ids.name).value.trim(), montant = budgetCents(el(ids.amount).value) / 100, kind = el(ids.kind).value;
      const commun = el(ids.common).checked, quotePart = expenseQuotePartFinance(ids.share,commun);
      if (!nom || !Number.isFinite(montant) || montant <= 0 || quotePart == null) throw Error("Vérifiez le nom, le montant et la part personnelle.");
      const scheduled = Boolean(repeat && (repeat.checked || !row && !noDate.checked && date.value > today));
      const keepReference = Boolean(reference || !row && (noDate.checked || scheduled));
      if (!row && !keepReference && (!validDateFinance(date.value) || date.value > today)) throw Error("Renseignez une date de paiement ou programmez le prélèvement.");
      const bankFields = keepReference ? {compteId:bank.value} : readTransactionFieldsFinance(row,false);
      if (!bankFields) throw Error("Vérifiez la date de paiement.");
      const updated = {...row,id:row?.id ?? financeId(),nom,montant,...bankFields,
        categorie:el(ids.category).value,commun,quotePart,carte:el("editDepenseCarte").value,
        exceptionnelle:el(row ? "editDepenseExceptionnelle" : "depenseExceptionnelle").checked,
        ...(row ? financeExpenseClassificationPatch(row,kind) : {type:kind})};
      if (keepReference) {
        updated.referenceBudget = true;
        if (!row) updated.referenceDepuis = today.slice(0,7);
      } else {
        const changed = !row || financeDate(row) !== date.value;
        if (changed) updated.mois = date.value.slice(0,7) || row?.mois;
        if (month && (month.dataset.changed || month.value !== financeExpensePeriod(row))) {
          if (month.value && !validDateFinance(month.value + "-01")) throw Error("Vérifiez le mois de classement.");
          if (date.value) updated.moisBudget = month.value;
          else { updated.mois = month.value; updated.moisBudget = ""; }
        }
        if (row?.rapprochement && (!sameFinanceId(updated.compteId,row.compteId) || updated.date !== row.date || updated.montant !== row.montant)) {
          throw Error("Dissociez le paiement enregistré avant de modifier sa date, son montant ou son compte.");
        }
        if (selector?.value) {
          if (window.depensesDetail.some(item => item.rapprochement === selector.value)) throw Error("Ce paiement a déjà été associé.");
          updated.rapprochement = selector.value;
          const linked = financeSchedules().find(item => hasScheduleFinance(updated,item));
          updated.exceptionnelle ||= Boolean(linked && financeExpenseExceptional(linked));
        }
      }
      const schedules = financeSchedules();
      let nextRule;
      if (scheduled) {
        if (!bank.value || bank.value === "externe" && !commun) throw Error("Sélectionnez le compte à débiter.");
        if (!["fixe","variable"].includes(kind)) throw Error("Choisissez Fixe ou Variable pour programmer le paiement.");
        const start = first.value || date.value || today;
        const annual = frequency.value === "regularisation";
        const financed = credit.checked;
        const values = name => [...form.querySelectorAll(`[name="${name}"]:checked`)].map(input => Number(input.value));
        nextRule = {...rule,id:rule?.id || financeId(),referenceBudgetId:String(updated.id),nom,montant,
          compteId:bank.value,categorie:updated.categorie,commun,quotePart,exceptionnelle:updated.exceptionnelle,
          date:start,frequence:financed || annual ? "mensuelle" : repeat.checked ? frequency.value : "ponctuelle",fin:el("depenseFin").value,
          jour:el("depenseJour").value ? Number(el("depenseJour").value) : null,
          moisActifs:values("depenseMoisActifs"),moisExclus:values("depenseMoisExclus"),
          icone:el("depenseIcone").value,estimation:el("depenseEstimation").checked ? "historique" : "manuel",
          confirmee:el("depenseConfirmee").checked,nature:financed ? "credit" : kind,
          mensualisation:annual && !financed,regularisation:annual && !financed ? {
            date:el("depenseRegularisationDate").value,montant:el("depenseRegularisationAmount").value === "" ? null : Number(el("depenseRegularisationAmount").value),
            confirmee:el("depenseRegularisationConfirmed").checked
          } : null};
        if (!validDateFinance(start)) throw Error("Vérifiez la date du premier prélèvement.");
        if (row && !reference && !rule && financeDate(row) >= start) throw Error("Choisissez un premier prélèvement après le paiement déjà enregistré.");
        if (financed) nextRule = configureFinanceCredit(nextRule,new FormData(form));
        if (rule && budgetKind(rule) === "credit" && !financed) throw Error("Terminez ce financement depuis sa fiche.");
        if (rule && rule.date < today) {
          if (!sameFinanceId(bank.value,budgetOccurrenceAccount(rule,today))) {
            nextRule.affectations = {...rule.affectations,[today]:bank.value};
            nextRule.compteId = rule.compteId;
          } else nextRule.compteId = rule.compteId;
          if (montant !== (rule.revisions?.[Object.keys(rule.revisions || {}).sort().findLast(day => day <= today)]?.montant ?? rule.montant)) {
            nextRule.revisions = {...rule.revisions,[today]:{montant,confirmee:nextRule.confirmee}};
            nextRule.montant = rule.montant;
          }
        }
        validateBudgetSchedule(nextRule);
        if (rule && window.depensesDetail.some(payment => hasScheduleFinance(payment,rule) &&
          (!budgetScheduleHasDate(nextRule,JSON.parse(payment.rapprochement)[1]) ||
           !sameFinanceId(payment.compteId,budgetOccurrenceAccount(nextRule,financeDate(payment)))))) {
          throw Error("Cette modification déplacerait un paiement associé. Choisissez une date d’application depuis la fiche du prélèvement.");
        }
      } else if (rule) {
        if (budgetKind(rule) === "credit") throw Error("Terminez ce financement depuis sa fiche.");
        if (!confirm("Retirer les prochains prélèvements et conserver les paiements enregistrés ?")) return;
        nextRule = {...rule,arret:today};
      }
      const rows = window.depensesDetail;
      if (row && !rows.includes(row)) throw Error("La dépense a changé. Rouvrez sa fiche.");
      const proposed = row ? rows.map(item => item === row ? updated : item) : [...rows,updated];
      if (row && !reference && (row.montant !== updated.montant || !sameFinanceId(row.compteId,updated.compteId) || updated.date !== row.date)) {
        const changes = financeAccounts().filter(account => [row.compteId,updated.compteId].some(id => sameFinanceId(id,account.id))).flatMap(account => {
          const real = list => financeProjection(account,today,schedules,window.revenusDetail,list,today)?.real;
          const old = real(rows), next = real(proposed);
          return old != null && next != null && old !== next ? [account.nom + " · " + balanceMoney(old) + " → " + balanceMoney(next)] : [];
        });
        if (changes.length && !confirm("Cette modification change le solde de Balance. " + changes.join(" / ") + ". Confirmer ?")) return;
      }
      const patch = {depensesDetail:JSON.stringify(proposed)};
      if (nextRule) patch.finance_echeances = JSON.stringify(rule ? schedules.map(item => sameFinanceId(item.id,rule.id) ? nextRule : item) : [...schedules,nextRule]);
      if (nextRule?.financement) Object.assign(patch,groupPatch(nextRule,new FormData(form)));
      await financeStore.write(patch,Boolean(patch.finance_groupes && !financeStore.getItem("finance_groupes")));
      refreshApp();
      if (onSaved) onSaved(window.depensesDetail.find(item => sameFinanceId(item.id,updated.id)) || updated);
      else {
        closeModal();
        announceBalanceExpense(scheduled ? nextRule : updated,scheduled);
      }
      showToast(scheduled ? "Programmation enregistrée" : "Dépense enregistrée");
    } catch (error) {
      balanceOperationError(error.message);
    } finally { button.disabled = false; }
  };
}

async function supprimerDepense(index){
  const expense = window.depensesDetail[index];
  if (!expense) return false;
  if (financeSchedules().some(rule => sameFinanceId(rule.referenceBudgetId,expense.id))) {
    showToast("Cette dépense est liée à un échéancier. Son historique est conservé.");
    return false;
  }
  try {
    await financeStore.write({depensesDetail: JSON.stringify(window.depensesDetail.filter((_,i) => i !== index))});
    refreshApp();
    showToast("Dépense supprimée");
    return true;
  } catch (error) {
    balanceOperationError(error.message);
    return false;
  }
}

// =========================
// CLE UNIQUE TRANSACTION
// =========================

document.addEventListener(
  "click",
  (e) => {

    if(
      !e.target.closest(
        ".depense-row"
      )
    ){

      document
        .querySelectorAll(
          ".depense-row"
        )
        .forEach(c => {

          c.classList.remove(
            "swiped"
          );

          c.querySelector(
            ".depense-content"
          )?.classList.remove(
            "swiped"
          );

        });

    }

  }
);

function expenseQuotePartFinance(id, shared) {
  if (!shared) return 100;
  const input = document.getElementById(id);
  const share = input.valueAsNumber;
  if (!Number.isFinite(share) || share < 0 || share > 100) {
    showToast("Indiquez une quote-part de 0 à 100 %.");
    return null;
  }
  return share;
}
