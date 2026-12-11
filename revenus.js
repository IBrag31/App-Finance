console.log("revenus.js SYNC CLEAN ✅");

// =========================
// UTILS DATE
// =========================

function formatMois(moisStr){
  const [annee, mois] = moisStr.split("-");
  const date = new Date(annee, mois - 1);

  let str = date.toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric"
  });

  return str.charAt(0).toUpperCase() + str.slice(1);
}

// =========================
// ESPECES (GLOBAL)
// =========================

function renderEspeces(){
  const el = document.getElementById("especesValue");
  if(!el) return;

  el.innerText = euroShort(window.especes);

  el.style.transform = "scale(1.1)";
  setTimeout(()=> el.style.transform = "scale(1)", 120);
}

function editEspeces(){

  openModal("Modifier espèces", `

    <input
      id="editEspecesInput"
      class="modal-input"
      type="number"
      inputmode="decimal"
      value="${escapeFinance(window.especes || 0)}"
      placeholder="Montant espèces"
    >

    <button
      id="btnSaveEspeces"
      class="modal-button"
    >
      Enregistrer
    </button>

  `);

  setTimeout(() => {

    document
      .getElementById("editEspecesInput")
      ?.focus();

  }, 120);

  document
    .getElementById("btnSaveEspeces")
    ?.addEventListener("click", () => {

      const value =
        parseFloat(
          document
            .getElementById("editEspecesInput")
            ?.value
        );

      window.especes =
        isNaN(value) ? 0 : value;

      saveAll();

      refreshApp();

      closeModal();

      showToast?.("💵 Espèces modifiées");

    });

}

// =========================
// LOGIQUE
// =========================

function getRevenusDuMois(mois){

  return financeExternal(window.revenusDetail)

    .filter(r => {

      return (

        r.moisBudget ||

        r.mois

      ) === mois;

    })

    .reduce(

      (sum, r) =>

        sum + (Number(r.montant) || 0),

      0

    );

}

function getTotalRevenus(){
  return financeExternal(window.revenusDetail)
    .reduce((sum, r) => sum + (Number(r.montant) || 0), 0);
}

// =========================
// RENDER
// =========================

function renderRevenusPage(){

  const list =
    document.getElementById("revenusList");

  if(!list) return;

  // reset liste
  list.innerHTML = "";

  // sécurité
  if(!Array.isArray(window.revenusDetail)){
    window.revenusDetail = [];
  }

  // tri revenus
  financeExternal(window.revenusDetail)

    .sort((a, b) =>
      String(b.mois || "").localeCompare(String(a.mois || ""))
    )

    .forEach((r) => {

      const div =
  document.createElement("div");

div.className =
  "revenu-card";

      div.addEventListener("click", () => {

  if(
    div.classList.contains("swiped")
  ){
    return;
  }

  modifierRevenu(r);

});

      div.innerHTML = `

  <div class="revenu-actions">

    <button
      class="revenu-edit"
      data-id="${escapeFinance(r.id)}"
    >
      Modifier
    </button>

    <button
      class="revenu-delete"
      data-id="${escapeFinance(r.id)}"
    >
      Supprimer
    </button>

  </div>

  <div class="revenu-content">

    <div
      style="
        display:flex;
        justify-content:space-between;
        align-items:flex-start;
        gap:12px;
      "
    >

      <div>

        <div style="font-weight:600;">
          💰 ${escapeFinance(r.nom)}
        </div>

        <div
          style="
            opacity:.55;
            font-size:13px;
            margin-top:3px;
          "
        >
          ${formatMois(r.mois)}
        </div>

      </div>

      <div
        style="
          font-weight:700;
          font-size:17px;
          color:#22c55e;
          white-space:nowrap;
        "
      >
        ${euro(r.montant)}
      </div>

    </div>

  </div>

`;

      div
  .querySelector(".revenu-delete")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    supprimerRevenu(r.id);

  });

div
  .querySelector(".revenu-edit")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    modifierRevenu(r);

  });
  
  const content =
  div.querySelector(
    ".revenu-content"
  );
  
  let startX = 0;

div.addEventListener(
  "touchstart",
  (e) => {

    startX =
      e.touches[0].clientX;

  }
);

div.addEventListener(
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
          ".revenu-card"
        )
        .forEach(c => {

          c.classList.remove(
            "swiped"
          );

          c.querySelector(
            ".revenu-content"
          )?.classList.remove(
            "swiped"
          );

        });

      div.classList.add(
        "swiped"
      );

      content.classList.add(
        "swiped"
      );

    }

    // swipe droite
    if(delta < -50){

      div.classList.remove(
        "swiped"
      );

      content.classList.remove(
        "swiped"
      );

    }

  }
);

      list.appendChild(div);

    });

  // total global
  const totalGlobal =
    getTotalRevenus() + window.especes;

  setText(
    "revenusPage",
    euro(totalGlobal)
  );

  // mois budget
  const moisBudget =
  getMoisBudget();

  // label mois
  const label =
    document.getElementById("moisActuelLabel");

  if(label){

    label.innerText =
      formatMois(moisBudget);

  }

  // total mois
  const totalMois =
    getRevenusDuMois(moisBudget);

  setText(
    "revenusMois",
    euro(totalMois)
  );

}

// =========================
// MODAL
// =========================

function openAddRevenu(){

  const moisActuel =
    getMoisBudget().slice(5,7);

  openModal("Ajouter un revenu", `

    <input
      id="revenuNom"
      class="modal-input"
      placeholder="Nom du revenu"
    >

    <input
      id="revenuMontant"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Montant"
    >

    <select
      id="revenuMois"
      class="modal-input"
    >

      <option value="01">Janvier</option>
      <option value="02">Février</option>
      <option value="03">Mars</option>
      <option value="04">Avril</option>
      <option value="05">Mai</option>
      <option value="06">Juin</option>
      <option value="07">Juillet</option>
      <option value="08">Août</option>
      <option value="09">Septembre</option>
      <option value="10">Octobre</option>
      <option value="11">Novembre</option>
      <option value="12">Décembre</option>

    </select>

    ${transactionFieldsFinance(null, true)}

    <button
      id="btnValidateRevenu"
      class="modal-button"
    >
      Ajouter
    </button>

  `);

  // mois actuel
  document
    .getElementById("revenuMois")
    .value = moisActuel;

  // focus iPhone
  setTimeout(() => {

    document
      .getElementById("revenuNom")
      ?.focus();

  }, 120);

  // validation
  document
    .getElementById("btnValidateRevenu")
    ?.addEventListener("click", () => {

      validerRevenu();

    });

}

// =========================
// CRUD (SYNC GLOBAL)
// =========================

function validerRevenu(){

  const nom =
    document
      .getElementById("revenuNom")
      ?.value
      .trim();

  const montant =
    parseFloat(
      document
        .getElementById("revenuMontant")
        ?.value
    );

  const moisInput =
    document
      .getElementById("revenuMois");

  const annee =
    getMoisBudget()
      .slice(0,4);

  const mois =
    `${annee}-${moisInput.value}`;

  // =========================
  // MOIS BUDGET
  // =========================

  let moisBudget = mois;

  if(
    nom.trim().toLowerCase().startsWith("salaire")
  ){

    const [annee, moisNum] =
      mois.split("-").map(Number);

    const date =
      new Date(
        annee,
        moisNum,
        1
      );

    moisBudget =
      `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2,"0")}`;

  }

  // validation
  if(!nom || isNaN(montant) || montant <= 0){

    showToast?.("⚠️ Montant invalide");

    return;

  }

  // sécurité
  if(!Array.isArray(window.revenusDetail)){
    window.revenusDetail = [];
  }

  const bankFields = readTransactionFieldsFinance(null, true);
  if (!bankFields) return;

  // ajout revenu

  window.revenusDetail.push({

    id: financeId(),

    nom,

    montant:
      Math.round(montant * 100) / 100,

    mois,

    moisBudget,
    ...bankFields

  });

  saveAll();

  refreshApp();

  closeModal();

  showToast?.("💰 Revenu ajouté");

}

// =========================

function modifierRevenu(revenu){

  openModal("Modifier revenu", `

    <input
      id="editRevenuNom"
      class="modal-input"
      value="${escapeFinance(revenu.nom)}"
    >

    <input
      id="editRevenuMontant"
      class="modal-input"
      type="number"
      value="${escapeFinance(revenu.montant)}"
    >

    ${transactionFieldsFinance(revenu, true)}

    <button
      id="btnSaveRevenu"
      class="modal-button"
    >
      Enregistrer
    </button>
    <button id="balance-delete-transaction" class="balance-button" type="button">Supprimer</button>

  `);

  document.getElementById("balance-delete-transaction").onclick = () => {
    if (confirm("Supprimer ce revenu ?")) {
      supprimerRevenu(revenu.id);
      closeModal();
    }
  };


  setTimeout(() => {

    document
      .getElementById("editRevenuNom")
      ?.focus();

  }, 120);

  document
    .getElementById("btnSaveRevenu")
    ?.addEventListener("click", () => {

      const nouveauNom =
        document
          .getElementById("editRevenuNom")
          ?.value
          .trim();

      const nouveauMontant =
        parseFloat(
          document
            .getElementById("editRevenuMontant")
            ?.value
        );

      if(
        !nouveauNom ||
        isNaN(nouveauMontant) ||
        nouveauMontant <= 0
      ){

        showToast?.("⚠️ Montant invalide");
        return;

      }

      const index =
        window.revenusDetail
          .findIndex(r => r.id === revenu.id);

      if(index === -1) return;

      const bankFields = readTransactionFieldsFinance(revenu, true);
      if (!bankFields) return;
      if (revenu.rapprochement && (bankFields.compteId !== String(revenu.compteId) ||
        bankFields.date !== revenu.date || budgetCents(nouveauMontant) !== budgetCents(revenu.montant))) {
        showToast("Annulez d’abord le rapprochement de ce revenu.");
        return;
      }
      Object.assign(window.revenusDetail[index], bankFields);

      window.revenusDetail[index].nom =
        nouveauNom;

      window.revenusDetail[index].montant =
        Math.round(nouveauMontant * 100) / 100;

      saveAll();
      refreshApp();

      closeModal();

      showToast?.("✏️ Revenu modifié");

    });

}

// =========================

function supprimerRevenu(id){

  window.revenusDetail = window.revenusDetail.filter(r => r.id !== id);

  saveAll();
  refreshApp();

  showToast?.("🗑️ Revenu supprimé");
  
  
}

document.addEventListener(
  "click",
  (e) => {

    if(
      !e.target.closest(".revenu-card")
    ){

      document
        .querySelectorAll(".revenu-card")
        .forEach(c => {

          c.classList.remove("swiped");

          c.querySelector(".revenu-content")
            ?.classList.remove("swiped");

        });

    }

  }
);