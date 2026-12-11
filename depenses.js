console.log("depenses.js SYNC CLEAN ✅");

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

function calculTotalDepensesMois(){

  return financeExternal(window.depensesDetail).reduce((sum, d) => {

    const valeur = budgetExpenseAmount(d);

    // Les dépenses CB ne comptent
    // que pour le mois sélectionné
    if(d.type === "CB"){

      return d.mois === getMoisBudget()

        ? sum + valeur

        : sum;

    }

    // Les dépenses fixes et variables
    // restent permanentes
    return sum + valeur;

  }, 0);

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
${escapeFinance(d.categorie || "📦 Autre")}
</div>

    ${
      d.commun
        ? `
          <div style="
            color:#60a5fa;
            font-size:12px;
            margin-top:2px;
          ">
            👥 Dépense commune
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

function validerDepense(){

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

    showToast?.("⚠️ Valeur invalide");

    return;

  }

  // sécurité
  if(!Array.isArray(window.depensesDetail)){
    window.depensesDetail = [];
  }

  const bankFields = readTransactionFieldsFinance(null, false);
  if (!bankFields) return;

  // ajout
  window.depensesDetail.push({

  id: financeId(),

  nom,

  montant:
    Math.round(montant * 100) / 100,

  ...bankFields,

  mois: bankFields.date.slice(0, 7),

  type,

  categorie,

  commun,
  quotePart

});

  saveAll();

  refreshApp();

  closeModal();

  showToast?.("💸 Dépense ajoutée");

}

// =========================
// MODAL
// =========================

function openAddDepense(){

  openModal("Ajouter une dépense", `

    <input
      id="depenseNom"
      class="modal-input"
      placeholder="Nom de la dépense"
    >

    <input
      id="depenseMontant"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Montant"
    >

    <select
      id="typeDepense"
      class="modal-input"
    >

      <option value="fixe">
        📦 Fixe
      </option>

      <option value="variable">
        🛒 Variable
      </option>

      <option value="recurrente">Récurrente</option>
      <option value="courante">Courante</option>
      <option value="exceptionnelle">Exceptionnelle</option>
    </select>

    <select
      id="categorieDepense"
      class="modal-input"
    >

      ${window.getCategoriesFinance().map(cat => `

        <option value="${escapeFinance(cat)}">
          ${escapeFinance(cat)}
        </option>

      `).join("")}

    </select>

    <label
      style="
        display:flex;
        align-items:center;
        gap:10px;
        margin-bottom:14px;
        color:white;
      "
    >

      <input
        type="checkbox"
        id="depenseCommune"
      >

      Dépense commune

    </label>

    <label>Part personnelle si dépense commune (%) <input id="depenseQuotePart" class="modal-input" type="number" step="0.01" min="0" max="100" value="50"></label>
    ${transactionFieldsFinance(null, false)}

    <button
      id="btnValidateDepense"
      class="modal-button"
    >
      Ajouter
    </button>

  `);

  // focus auto iPhone
  setTimeout(() => {

    document
      .getElementById("depenseNom")
      ?.focus();

  }, 120);

  // validation
  document
    .getElementById("btnValidateDepense")
    ?.addEventListener("click", () => {

      validerDepense();

    });

}

// =========================
// MODIFIER
// =========================

function modifierDepense(index){

  const depense =
    window.depensesDetail[index];

  if(!depense) return;

  openModal("Modifier dépense", `

    <input
      id="editDepenseNom"
      class="modal-input"
      value="${escapeFinance(depense.nom)}"
    >

    <input
      id="editDepenseMontant"
      class="modal-input"
      type="number"
      value="${escapeFinance(depense.montant)}"
    >

    ${
  depense.type === "CB"
    ? ""
    : `

      <select
        id="editTypeDepense"
        class="modal-input"
      >

        <option
          value="fixe"
          ${depense.type === "fixe" ? "selected" : ""}
        >
          📦 Fixe
        </option>

        <option
          value="variable"
          ${depense.type === "variable" ? "selected" : ""}
        >
          🛒 Variable
        </option>

        <option value="recurrente" ${depense.type === "recurrente" ? "selected" : ""}>Récurrente</option>
        <option value="courante" ${depense.type === "courante" ? "selected" : ""}>Courante</option>
        <option value="exceptionnelle" ${depense.type === "exceptionnelle" ? "selected" : ""}>Exceptionnelle</option>

      </select>

    `
}

<label
  style="
    display:flex;
    align-items:center;
    gap:10px;
    margin-bottom:14px;
    color:white;
  "
>

  <input
    type="checkbox"
    id="editDepenseCommune"
    ${depense.commun ? "checked" : ""}
  >

  Dépense commune

</label>
    
    <select
  id="editCategorie"
  class="modal-input"
>

  ${window.getCategoriesFinance().map(cat => `

    <option
      value="${escapeFinance(cat)}"
      ${depense.categorie === cat ? "selected" : ""}
    >
      ${escapeFinance(cat)}
    </option>

  `).join("")}

</select>

    <label>Part personnelle si dépense commune (%) <input id="editDepenseQuotePart" class="modal-input" type="number" step="0.01" min="0" max="100" value="${budgetExpenseShare(depense.commun ? depense : {commun: true})}"></label>
    ${transactionFieldsFinance(depense, false)}

    <button
      id="btnSaveDepense"
      class="modal-button"
    >
      Enregistrer
    </button>
    <button id="balance-delete-transaction" class="balance-button" type="button">Supprimer</button>

  `);

  document.getElementById("balance-delete-transaction").onclick = () => {
    if (confirm("Supprimer cette dépense ?")) {
      supprimerDepense(index);
      closeModal();
    }
  };


  setTimeout(() => {

    document
      .getElementById("editDepenseNom")
      ?.focus();

  }, 120);

  document
    .getElementById("btnSaveDepense")
    ?.addEventListener("click", () => {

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
        ?.value || "variable";
          
          const nouvelleCategorie =
  document
    .getElementById("editCategorie")
    ?.value || "📦 Autre";
    
    const commun =
  document
    .getElementById("editDepenseCommune")
    ?.checked || false;

      if(
        !nouveauNom ||
        isNaN(nouveauMontant) ||
        nouveauMontant <= 0
      ){

        showToast?.("⚠️ Valeur invalide");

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

      window.depensesDetail[index] = {

  ...depense,
  ...bankFields,
  mois: getMoisFromDate(bankFields.date) || depense.mois,

  nom: nouveauNom,

  montant:
    Math.round(nouveauMontant * 100) / 100,

  type: nouveauType,

  categorie: nouvelleCategorie,

  commun,
  quotePart

};

      saveAll();

      refreshApp();

      closeModal();

      showToast?.("✏️ Dépense modifiée");

    });

}

// =========================
// SUPPRIMER
// =========================

function supprimerDepense(index){

  window.depensesDetail.splice(index,1);

  saveAll();
  refreshApp();

  showToast?.("🗑️ Dépense supprimée");
  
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
