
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
  return financeExternal(window.depensesDetail).filter(row => financeExpensePeriod(row) === getMoisBudget() && !financeExpenseExceptional(row) &&
    (row.commun || !financeJoint(financeAccounts().find(account => sameFinanceId(account.id, row.compteId)))) &&
    financeDate(row) <= getDateAujourdhui()).reduce((sum, row) => sum + budgetExpenseAmount(row), 0);
}

// =========================
// RENDER PAGE
// =========================

function renderDepensesPage(){

  const fixes =
    document.getElementById("depensesFixesPage");

  const variables =
    document.getElementById("depensesVariablesPage");

  const cb =
  document.getElementById("depensesCBPage");

  if(fixes) fixes.innerHTML = "";
  if(variables) variables.innerHTML = "";
  if(cb){
  cb.innerHTML = "";
}

  // sécurité
  if(!Array.isArray(window.depensesDetail)){
    window.depensesDetail = [];
  }

  let totalFixes = 0;
  let totalVariables = 0;
  let totalCB = 0;

  window.depensesDetail.forEach((d, i) => {
    if (isFinanceInternal(d)) return;

    // Les transactions Apple Pay
// ne s'affichent que pour le mois sélectionné
if(
  d.type === "CB" &&
  d.mois !== getMoisBudget()
){
  return;
}

    const montantBrut =
  Number(d.montant) || 0;

const montant = budgetExpenseAmount(d);

    const row =
      document.createElement("div");

    row.className =
  "depense-row swipe-card";

    // clic modification
    row.addEventListener("click", () => {

  if(
    row.classList.contains("swiped")
  ){
    return;
  }

  modifierDepense(i);

});

    row.innerHTML = `

<div class="depense-actions">

  <button
    class="depense-edit"
  >
    Modifier
  </button>

  <button
    class="depense-delete"
  >
    Supprimer
  </button>

</div>

<div class="depense-content">

  <div style="flex:1">

    <div>
      ${escapeFinance(d.nom)}
    </div>
    
    <div style="
opacity:.7;
font-size:12px;
margin-top:2px;
">
${balanceIcon(financeCategoryIcon(d.categorie || "📦 Autre"))}${escapeFinance(balancePlainLabel(d.categorie || "📦 Autre"))}
</div>

    ${
      d.commun
        ? `
          <div style="
            color:#60a5fa;
            font-size:12px;
            margin-top:2px;
          ">
            Dépense commune
          </div>
        `
        : ""
    }


    <div style="
      opacity:0.6;
      font-size:13px;
      margin-top:2px;
    ">

      ${
        d.commun
          ? `${euro(montantBrut)} • Ma part : ${euro(montant)}`
          : euro(montant)
      }

    </div>

  </div>

</div>

`;

row
  .querySelector(".depense-edit")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    modifierDepense(i);

  });

row
  .querySelector(".depense-delete")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    if(
      confirm(
        "Supprimer cette dépense ?"
      )
    ){

      supprimerDepense(i);

    }

  });
  
  const content =
  row.querySelector(
    ".depense-content"
  );

let startX = 0;

row.addEventListener(
  "touchstart",
  (e) => {

    startX =
      e.touches[0].clientX;

  }
);

row.addEventListener(
  "touchend",
  (e) => {

    const endX =
      e.changedTouches[0].clientX;

    const delta =
      startX - endX;

    // swipe gauche
    if(delta > 50){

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

      row.classList.add(
        "swiped"
      );

      content.classList.add(
        "swiped"
      );

    }

    // swipe droite
    if(delta < -50){

      row.classList.remove(
        "swiped"
      );

      content.classList.remove(
        "swiped"
      );

    }

  }
);

    // append

if(
  d.type === "CB" ||
  d.categorie === "CB"
){

  if(cb){
    cb.appendChild(row);
  }

  totalCB += montant;

}

else if(d.type === "fixe"){

  if(fixes){
    fixes.appendChild(row);
  }

  totalFixes += montant;

}

else{

  if(variables){
    variables.appendChild(row);
  }

  totalVariables += montant;

}

  });

  // totaux
setText(
  "totalFixesPage",
  euro(totalFixes)
);

setText(
  "totalVariablesPage",
  euro(totalVariables)
);

setText(
  "totalCBPage",
  euro(totalCB)
);

// Total global
const totalGlobal =
  totalFixes +
  totalVariables +
  totalCB;

setText(
  "depensesTotalPage",
  euro(totalGlobal)
);

// Total dépenses communes
const totalCommunes =
  financeExternal(window.depensesDetail).reduce((sum, d) => {

    // Apple Pay uniquement pour le mois sélectionné
    if(
      d.type === "CB" &&
      d.mois !== getMoisBudget()
    ){
      return sum;
    }

    return sum + (d.commun ? budgetExpenseAmount(d) : 0);

  }, 0);

setText(
  "depensesCommunesPage",
  euro(totalCommunes)
);

}

// =========================
// AJOUT
// =========================

async function validerDepense(){

  const nom =
    document
      .getElementById("depenseNom")
      ?.value
      .trim();

  const montant =
    parseFloat(
      document
        .getElementById("depenseMontant")
        ?.value
    );

  const type =
    document
      .getElementById("typeDepense")
      ?.value || "variable";
      
      const commun =
  document
    .getElementById("depenseCommune")
    ?.checked || false;
    
    const categorie =
document
  .getElementById("categorieDepense")
  ?.value || "📦 Autre";

  const quotePart = expenseQuotePartFinance("depenseQuotePart", commun);
  if (quotePart === null) return;

  // validation
  if(!nom || isNaN(montant) || montant <= 0){

    balanceOperationError("Renseignez un intitulé et un montant positif.");

    return;

  }

  // sécurité
  if(!Array.isArray(window.depensesDetail)){
    window.depensesDetail = [];
  }

  const bankFields = readTransactionFieldsFinance(null, false);
  if (!bankFields) return;

  const exceptionnelle = document.getElementById("depenseExceptionnelle").checked || type === "exceptionnelle";
  const today = getDateAujourdhui();
  const status = document.getElementById("depenseStatut");
  const planifier = status.value === "prevu" || bankFields.date > today && !status.dataset.userChoice;
  const repeat = document.getElementById("depenseRepeter").checked;
  if (!planifier && bankFields.date > today) { balanceOperationError("Choisissez À payer pour une date future."); return; }
  let schedule;
  if (planifier || repeat) {
    if (!bankFields.compteId || bankFields.compteId === "externe" && !commun) {
      balanceOperationError("Sélectionnez le compte à débiter."); return;
    }
    const jour = Number(document.getElementById("depenseJour").value || bankFields.date.slice(8));
    if (!Number.isInteger(jour) || jour < 1 || jour > 31) {
      balanceOperationError("Le jour du prélèvement doit être compris entre 1 et 31."); return;
    }
    const first = repeat && !planifier ? budgetNextMonth(bankFields.date.slice(0,7)) : bankFields.date.slice(0,7);
    const date = repeat && !planifier ? first + "-" + String(Math.min(jour, monthControlsFinance(first).lastDay)).padStart(2,"0") : bankFields.date;
    const frequence = repeat ? document.getElementById("depenseFrequence").value : "ponctuelle";
    schedule = {id:financeId(), nom, compteId:bankFields.compteId, montant:budgetCents(montant)/100, date, nature:type,
      commun, quotePart, categorie, exceptionnelle, ...(repeat ? {jour} : {}), frequence,
      fin:document.getElementById("depenseFin").value,
      moisExclus:[...document.querySelectorAll("[name=depenseMoisExclus]:checked")].map(input => Number(input.value)),
      estimation:document.getElementById("depenseEstimation").checked ? "historique" : "manuel",
      confirmee:document.getElementById("depenseConfirmee").checked, icone:document.getElementById("depenseIcone").value};
    try { validateBudgetSchedule(schedule); }
    catch (error) { balanceOperationError(error.message); return; }
  }
  const link = document.getElementById("depenseEcheance").value;
  if (!planifier && link && window.depensesDetail.some(row => row.rapprochement === link)) {
    showToast("Cette échéance est déjà rapprochée.");
    return;
  }
  const rule = link && financeSchedules().find(item => hasScheduleFinance({rapprochement: link}, item));
  const transaction = {id: financeId(), nom, montant: budgetCents(montant) / 100, ...bankFields,
    mois: bankFields.date.slice(0, 7), type, categorie, commun, quotePart, exceptionnelle: Boolean(exceptionnelle || rule?.exceptionnelle || rule?.nature === "exceptionnelle"), ...(link ? {rapprochement: link} : {})};
  try {
    const patch = planifier ? {} : {depensesDetail:JSON.stringify([...window.depensesDetail, transaction])};
    if (schedule) patch.finance_echeances = JSON.stringify([...financeSchedules(), schedule]);
    await financeStore.write(patch);
  } catch (error) {
    balanceOperationError(error.message);
    return;
  }

  refreshApp();

  closeModal();

  announceBalanceExpense(planifier ? schedule : transaction, planifier);

}

// =========================
// MODAL
// =========================

const newExpenseFields = {amount:"depenseMontant",name:"depenseNom",kind:"typeDepense",category:"categorieDepense",
  common:"depenseCommune",share:"depenseQuotePart",shareBox:"depensePartChamps",shareTotal:"depensePartMontant"};
const editExpenseFields = {amount:"editDepenseMontant",name:"editDepenseNom",category:"editCategorie",
  common:"editDepenseCommune",share:"editDepenseQuotePart",shareBox:"editDepensePart",shareTotal:"editDepensePartMontant"};

function balanceExpenseFormFields(ids,row,kinds,nature,account = "") {
  const categories = [...new Set([row?.categorie,...getCategoriesFinance()])].filter(Boolean);
  return `<label>Intitulé <input id="${ids.name}" class="modal-input" value="${escapeFinance(row?.nom)}"></label>
    <label>Montant (€) <input id="${ids.amount}" class="modal-input balance-amount-input" type="number" step=".01" min=".01" inputmode="decimal" value="${escapeFinance(row?.montant)}"></label>
    <label>Type <select id="${ids.kind}" class="modal-input">${kinds.map(([id,label]) =>
      `<option value="${escapeFinance(id)}" ${id === nature ? "selected" : ""}>${escapeFinance(label)}</option>`).join("")}</select></label>
    <label>Catégorie <select id="${ids.category}" class="modal-input">${row ? '<option value="">Sans catégorie</option>' : ""}
      ${categories.map(cat => `<option value="${escapeFinance(cat)}" ${cat === row?.categorie ? "selected" : ""}>${escapeFinance(balancePlainLabel(cat))}</option>`).join("")}</select></label>
    ${transactionFieldsFinance(row || (account ? {compteId:account,date:getDateAujourdhui()} : null),false)}
    <label><input id="${ids.common}" type="checkbox" ${row?.commun ? "checked" : ""}> Dépense commune</label>
    <div id="${ids.shareBox}" ${row?.commun ? "" : "hidden"}>
      <label>Ma part (%) <input id="${ids.share}" class="modal-input" type="number" step=".01" min="0" max="100" value="${row?.commun ? budgetExpenseShare(row) : 50}"></label>
      <p id="${ids.shareTotal}"></p>
    </div>`;
}

function syncBalanceExpenseShare(ids) {
  const field = key => document.getElementById(ids[key]);
  field("shareBox").hidden = !field("common").checked;
  setText(ids.shareTotal, "Ma part · " + euro(Number(field("amount").value) * Number(field("share").value) / 100));
}

function openAddDepense(compteId = ""){

  openModal("Nouvelle dépense", `<div class="balance-simple-expense">
    ${balanceExpenseFormFields(newExpenseFields,null,[["variable","Variable"],["fixe","Fixe"]],"variable",
      typeof compteId === "string" ? compteId : "")}
    <label>Paiement<select id="depenseStatut" class="modal-input"><option value="paye">Déjà payé</option><option value="prevu">À payer</option></select></label>
    <label><input id="depenseRepeter" type="checkbox"> Répéter chaque mois</label>
    <div id="depenseRepetition" hidden>
      <p id="depensePremierPaiement"></p>
      <label>Jour du prélèvement <input id="depenseJour" class="modal-input" type="number" min="1" max="31"></label>
      <label>Fréquence<select id="depenseFrequence" class="modal-input"><option value="mensuelle">Mensuelle</option><option value="trimestrielle">Trimestrielle</option><option value="semestrielle">Semestrielle</option><option value="annuelle">Annuelle</option></select></label>
    </div>
    <details><summary>Options supplémentaires</summary>
      <label><input id="depenseExceptionnelle" type="checkbox"> Dépense exceptionnelle</label>
      <label>Associer un prélèvement existant <select id="depenseEcheance" class="modal-input"></select></label>
      <div id="depenseOptionsPrevision" hidden>
        <label>Date de fin <input id="depenseFin" class="modal-input" type="date"></label>
        <label><input id="depenseEstimation" type="checkbox"> Estimer d’après l’historique</label>
        <label><input id="depenseConfirmee" type="checkbox"> Montant confirmé</label>
        <label>Icône <select id="depenseIcone" class="modal-input"><option value="">Icône de la catégorie</option>${Object.entries(continuityIcons).map(([id,[label]]) =>
          `<option value="${id}">${label}</option>`).join("")}</select></label>
        <fieldset><legend>Mois exclus chaque année</legend>${budgetMonths.map((label,i) =>
          `<label class="balance-month-choice"><input type="checkbox" name="depenseMoisExclus" value="${i+1}"> ${label}</label>`).join("")}</fieldset>
      </div>
    </details>
    <button id="btnValidateDepense" class="action-btn-liquid" type="button">Enregistrer</button>
    </div>`);

  const selector = document.getElementById("depenseEcheance");
  const account = document.getElementById("finance-transaction-account");
  const date = document.getElementById("finance-transaction-date");
  const amount = document.getElementById("depenseMontant");
  const sync = () => {
    const linked = new Set(window.depensesDetail.map(row => row.rapprochement));
    selector.replaceChildren(new Option("Aucune échéance associée", ""));
    if (!validDateFinance(date.value) || !account.value || !finiteFinance(amount.value)) return;
    const rules = financeSchedules().filter(rule => !budgetIncome(budgetKind(rule)));
    const history = budgetActualRows([], financeExternal(window.depensesDetail), financeDate);
    for (const event of budgetOccurrences(rules, budgetDateOffset(date.value, -5), budgetDateOffset(date.value, 5), history, financeLabel)) {
      if (event.compteId === account.value && !event.excluded && !linked.has(event.key) &&
        (event.cents === budgetCents(amount.value) || event.schedule.estimation === "historique" || event.nature === "variable")) {
        selector.add(new Option(event.date + " · " + event.schedule.nom, event.key));
      }
    }
  };
  for (const field of [account, date, amount]) field.addEventListener("input", sync);
  sync();

  const status = document.getElementById("depenseStatut"), common = document.getElementById("depenseCommune");
  const part = document.getElementById("depenseQuotePart"), repeat = document.getElementById("depenseRepeter");
  const display = () => {
    syncBalanceExpenseShare(newExpenseFields);
    document.getElementById("depenseRepetition").hidden = !repeat.checked;
    document.getElementById("depenseOptionsPrevision").hidden = !repeat.checked && status.value !== "prevu";
    setText("depensePremierPaiement", status.value === "prevu" ? "Premier paiement à la date sélectionnée." :
      "Première échéance le mois suivant le paiement enregistré.");
  };
  account.addEventListener("change", () => {
    const group = financeHousehold(financeAccounts().find(row => sameFinanceId(row.id,account.value)));
    const owner = group?.participants.find(person => person.id === group.proprietaireId);
    if (owner) part.value = owner.part / 100;
    display();
  });
  status.addEventListener("change", () => { status.dataset.userChoice = "yes"; });
  date.addEventListener("input", () => {
    delete status.dataset.userChoice;
    status.value = date.value > getDateAujourdhui() ? "prevu" : "paye";
    display();
  });
  for (const field of [status,common,part,repeat,amount]) field.addEventListener("input",display);
  account.dispatchEvent(new Event("change"));
  display();
  const button = document.getElementById("btnValidateDepense");
  button.onclick = async () => {
    button.disabled = true;
    try { await validerDepense(); } finally { button.disabled = false; }
  };
}

// =========================
// MODIFIER
// =========================

function modifierDepense(index, onSaved){

  const depense =
    window.depensesDetail[index];

  if(!depense) return;

  const nature = financeExpenseNature(depense) || "";
  const options = [["","À classer"],["fixe","Fixe"],["variable","Variable"],["recurrente","Récurrente"],["courante","Courante"],["exceptionnelle","Exceptionnelle"]];
  if (!options.some(([id]) => id === nature)) options.push([nature,nature]);
  const ids = {...editExpenseFields,kind:depense.type === "CB" ? "editDepenseNature" : "editTypeDepense"};
  openModal("Modifier la dépense", `<div class="balance-simple-expense">
    ${balanceExpenseFormFields(ids,depense,options,nature)}
    <details><summary>Options supplémentaires</summary>
      <label>Moyen de paiement <input class="modal-input" id="editDepenseCarte" value="${escapeFinance(depense.carte)}"></label>
      <label><input id="editDepenseExceptionnelle" type="checkbox" ${financeExpenseExceptional(depense) ? "checked" : ""}> Dépense exceptionnelle</label>
    </details>
    <div class="balance-inline-actions"><button type="button" id="btnSaveDepense" class="action-btn-liquid">Enregistrer</button>
    <button id="balance-delete-transaction" class="balance-button" type="button">Supprimer</button></div></div>`);
  for (const key of ["common","amount","share"]) document.getElementById(ids[key]).oninput = () => syncBalanceExpenseShare(ids);
  syncBalanceExpenseShare(ids);

  document.getElementById("balance-delete-transaction").onclick = async () => {
    if (confirm("Supprimer cette dépense ?") && await supprimerDepense(index)) closeModal();
  };


  setTimeout(() => {

    document
      .getElementById("editDepenseNom")
      ?.focus();

  }, 120);

  document
    .getElementById("btnSaveDepense")
    ?.addEventListener("click", async event => {

      const nouveauNom =
        document
          .getElementById("editDepenseNom")
          ?.value
          .trim();

      const nouveauMontant =
        parseFloat(
          document
            .getElementById("editDepenseMontant")
            ?.value
        );

      const nouveauType =
  depense.type === "CB"
    ? "CB"
    : document
        .getElementById("editTypeDepense")
        ?.value ?? depense.type;
          
          const nouvelleCategorie =
  document
    .getElementById("editCategorie")
    ?.value || "";
    
    const commun =
  document
    .getElementById("editDepenseCommune")
    ?.checked || false;

      if(
        !nouveauNom ||
        isNaN(nouveauMontant) ||
        nouveauMontant <= 0
      ){

        showToast?.("Valeur invalide");

        return;

      }

      const quotePart = expenseQuotePartFinance("editDepenseQuotePart", commun);
      if (quotePart === null) return;
      const bankFields = readTransactionFieldsFinance(depense, false);
      if (!bankFields) return;
      if (depense.rapprochement && (bankFields.compteId !== String(depense.compteId) ||
        bankFields.date !== depense.date || financeCents(nouveauMontant) !== financeCents(depense.montant))) {
        showToast("Annulez d’abord le rapprochement de cette opération.");
        return;
      }

      const updated = {

  ...depense,
  ...bankFields,
  mois: depense.mois || getMoisFromDate(bankFields.date),
  carte: document.getElementById("editDepenseCarte").value || depense.carte,

  nom: nouveauNom,

  montant:
    Math.round(nouveauMontant * 100) / 100,

  type: nouveauType,
  exceptionnelle: document.getElementById("editDepenseExceptionnelle").checked || nouveauType === "exceptionnelle",
  ...(nouveauType === "CB" ? {nature: document.getElementById("editDepenseNature")?.value || ""} : {}),

  categorie: nouvelleCategorie,

  commun,
  quotePart

};

      const before = financeDate(depense), after = financeDate(updated);
      const balances = financeAccounts().filter(row => [depense.compteId, updated.compteId].some(id => sameFinanceId(row.id,id)));
      const proposed = window.depensesDetail.map((row,i) => i === index ? updated : row);
      const today = getDateAujourdhui();
      const effect = balances.flatMap(account => {
        const calculate = rows => financeProjection(account,today,financeSchedules(),window.revenusDetail,rows,today)?.real;
        const old = calculate(window.depensesDetail), next = calculate(proposed);
        return old != null && next != null && old !== next ? [account.nom + " · " + balanceMoney(old) + " → " + balanceMoney(next)] : [];
      });
      if (effect.length && (before !== after || depense.compteId !== updated.compteId || depense.montant !== updated.montant) &&
        !confirm("Cette modification change le solde de Balance. " + effect.join(" / ") + ". Confirmer ?")) return;
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await financeStore.write({depensesDetail: JSON.stringify(proposed)});
      } catch (error) {
        balanceOperationError(error.message);
        return;
      } finally {
        button.disabled = false;
      }
      refreshApp();

      if (onSaved) onSaved(window.depensesDetail.find(row => row.id === updated.id) || updated);
      else closeModal();

      showToast?.("Dépense modifiée");

    });

}

// =========================
// SUPPRIMER
// =========================

async function supprimerDepense(index){
  if (!window.depensesDetail[index]) return false;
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
