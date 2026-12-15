
// =========================
// DATA
// =========================

window.atelier =
  window.atelier || [];

// =========================
// CALCULS
// =========================

function calculCoutTotal(appareil){

  return (

    (Number(appareil.achat) || 0)

    +

    (Number(appareil.pieces) || 0)

    +

    (Number(appareil.frais) || 0)

  );

}

function getAppareilsDuMois(){

  const mois =
    getMoisBudget();

  return window.atelier.filter(

    a => String(a.date || "").slice(0, 7) === mois

  );

}

function calculMarge(appareil){

  return (

    (Number(appareil.vente) || 0)

    -

    calculCoutTotal(appareil)

  );

}

function getTotalMarge(){

  return getAppareilsDuMois()

    .reduce(

      (sum, a) =>

        sum + calculMarge(a),

      0

    );

}

function getTotalAppareils(){

  return getAppareilsDuMois().length;

}

function getCapitalImmobilise(){

  return getAppareilsDuMois()

    .filter(a =>

      a.statut !== "vendu"

    )

    .reduce(

      (sum, a) =>

        sum + calculCoutTotal(a),

      0

    );

}

function getMargeMoyenne(){

  const appareils =
    getAppareilsDuMois();

  if(!appareils.length) return 0;

  return (

    getTotalMarge() /

    appareils.length

  );

}

// =========================
// COULEURS
// =========================

function getMargeColor(marge) {
  return marge < 0 ? "var(--balance-alert)" : "var(--color-revenus)";
}

async function persistAtelier(items, success, close = true) {
  if (persistAtelier.pending) return;
  persistAtelier.pending = true;
  const modalOpen = !document.getElementById("appModal").classList.contains("hidden");
  if (modalOpen) setBalanceModalBusy(true);
  try {
    await financeStore.write({atelier: JSON.stringify(items)});
    refreshApp();
    if (modalOpen) setBalanceModalBusy(false);
    if (close) closeModal();
    showToast(success);
  } catch (error) {
    openModal("Enregistrement Atelier échoué", '<p id="atelier-save-error" role="alert"></p>');
    document.getElementById("atelier-save-error").textContent = error.message || "Impossible d’enregistrer cet appareil.";
  } finally {
    persistAtelier.pending = false;
    if (modalOpen) setBalanceModalBusy(false);
  }
}

function getAppareilIcon(nom) {
  return balanceIcon(/iphone|tablet|ipad|téléphone|mac|ordinateur/i.test(String(nom)) ? "device" : "tools");
}

function renderAtelier(){

  const list =
    document.getElementById("atelierList");

  if(!list) return;

  list.innerHTML = "";

  // sécurité
  if(!Array.isArray(window.atelier)){
    window.atelier = [];
  }

  const appareilsDuMois =
    getAppareilsDuMois();

  // total marge
  const totalMarge =
    getTotalMarge();

  setText(
    "atelierTotalMarge",
    euro(totalMarge)
  );
  
  setText(
  "atelierResumeValue",
  euro(totalMarge)
);

  // couleur marge totale
  document
    .getElementById("atelierTotalMarge")
    ?.style.setProperty(
      "color",
      getMargeColor(totalMarge)
    );

  // total appareils
  setText(
    "atelierTotalAppareils",
    getTotalAppareils()
  );

  // marge moyenne
  setText(
    "atelierMargeMoyenne",
    euro(getMargeMoyenne())
  );

  // capital engagé
  setText(
    "atelierCapital",
    euro(
      getCapitalImmobilise()
    )
  );

  // aucun appareil
  if(!appareilsDuMois.length){

    list.innerHTML = `

      <div class="card">

        Aucun appareil
        pour ce mois

      </div>

    `;

    return;

  }

  // render appareils
  [...appareilsDuMois]

    .slice()

    .reverse()

    .forEach((a) => {

      const marge =
        calculMarge(a);

      const coutTotal =
        calculCoutTotal(a);

      const realIndex =
        window.atelier.findIndex(
          item => item.id === a.id
        );

      const row =
        document.createElement("div");

      row.className =
  "atelier-card swipe-card";

      row.addEventListener("click", () => {

  if(
    row.classList.contains("swiped")
  ){
    return;
  }

  modifierAppareil(realIndex);

});


      row.innerHTML = `

<div class="atelier-actions">

  <button
    class="atelier-edit"
  >
    Modifier
  </button>

  <button
    class="atelier-delete"
  >
    Supprimer
  </button>

</div>

<div class="atelier-content">

  <div class="atelier-top">

    <div class="atelier-title">

      ${getAppareilIcon(a.appareil)}
      ${escapeFinance(a.appareil)}

    </div>

    <div
      class="atelier-marge"
      style="
        color:${getMargeColor(marge)}
      "
    >

      ${Number(a.vente) > 0 ? (marge >= 0 ? "+" : "") + euro(marge) : "—"}
      <small>${a.statut === "vendu" ? "Réalisé" : "Potentiel"}</small>

    </div>

  </div>

  <div
    class="
      atelier-badge

      ${
        a.statut === "vendu"
          ? "badge-vendu"
          : a.statut === "repare"
          ? "badge-repare"
          : "badge-encours"
      }
    "
  >

    ${
      a.statut === "vendu"
        ? "Vendu"
        : a.statut === "repare"
        ? "Réparé"
        : "En réparation"
    }

  </div>

  <button class="balance-button atelier-link" type="button">Associer une transaction</button>

  <div class="atelier-infos">

    <div>
      Achat :
      <strong>${euro(a.achat)}</strong>
    </div>

    <div>
      Pièces :
      <strong>${euro(a.pieces)}</strong>
    </div>

    <div>
      Frais annexes
      <strong>${euro(a.frais || 0)}</strong>
    </div>

    <div>
      Vente :
      <strong>${euro(a.vente)}</strong>
    </div>

    <div>
      Coût total :
      <strong>${euro(coutTotal)}</strong>
    </div>

  </div>

</div>

`;

row.querySelector(".atelier-link").onclick = event => {
  event.stopPropagation();
  showAtelierLinks(a);
};

row
  .querySelector(".atelier-edit")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    modifierAppareil(realIndex);

  });

row
  .querySelector(".atelier-delete")
  ?.addEventListener("click", (e) => {

    e.stopPropagation();

    supprimerAppareil(a);

  });
  
  const content =
  row.querySelector(
    ".atelier-content"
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
          ".atelier-card"
        )
        .forEach(c => {

          c.classList.remove(
            "swiped"
          );

          c.querySelector(
            ".atelier-content"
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

      list.appendChild(row);

    });

}

// =========================
// MODAL AJOUT
// =========================

function openAddAppareil(){

  openModal("Ajouter appareil", `

    <input
      id="atelierNom"
      class="modal-input"
      placeholder="Nom appareil"
    >

    <input
      id="atelierAchat"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Prix achat"
    >

    <input
      id="atelierPieces"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Coût pièces"
    >

    <input
      id="atelierFrais"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Autres frais"
    >

    <input
      id="atelierVente"
      class="modal-input"
      type="number"
      inputmode="decimal"
      placeholder="Prix revente"
    >
    
    <div
  id="atelierPreview"
  class="atelier-preview"
>

  <div id="previewCoutTotal">
    Coût total : 0 €
  </div>

  <div id="previewMarge">
    Marge estimée : 0 €
  </div>

</div>

    <select
      id="atelierStatut"
      class="modal-input"
    >

      <option value="encours">
        En cours
      </option>

      <option value="repare">
        Réparé
      </option>

      <option value="vendu">
        Vendu
      </option>

    </select>

    <button
      id="btnAddAppareil"
      class="modal-button"
    >
      Ajouter
    </button>

  `);

  // focus iPhone
  setTimeout(() => {

    document
      .getElementById("atelierNom")
      ?.focus();

  }, 120);

  // validation
  document
    .getElementById("btnAddAppareil")
    ?.addEventListener("click", () => {

      validerAppareil();

    });
    
    updateAtelierPreview();
    
    [
  "atelierAchat",
  "atelierPieces",
  "atelierFrais",
  "atelierVente"
].forEach(id => {

  document
    .getElementById(id)
    ?.addEventListener(
      "input",
      () => {

        updateAtelierPreview();

      }
    );

});

}

function updateAtelierPreview(prefix = ""){

  const achat =
    parseFloat(
      document.getElementById(
        prefix
  ? prefix + "AtelierAchat"
  : "atelierAchat"
      )?.value
    ) || 0;

  const pieces =
    parseFloat(
      document.getElementById(
        prefix
  ? prefix + "AtelierPieces"
  : "atelierPieces"
      )?.value
    ) || 0;

  const frais =
    parseFloat(
      document.getElementById(
        prefix
  ? prefix + "AtelierFrais"
  : "atelierFrais"
      )?.value
    ) || 0;

  const vente =
    parseFloat(
      document.getElementById(
        prefix
  ? prefix + "AtelierVente"
  : "atelierVente"
      )?.value
    ) || 0;

  const coutTotal =
    achat + pieces + frais;

  const marge =
    vente - coutTotal;

  const coutEl =
    document.getElementById(
      "previewCoutTotal"
    );

  const margeEl =
    document.getElementById(
      "previewMarge"
    );

  if(coutEl){

    coutEl.textContent =
      `Coût total : ${euro(coutTotal)}`;

  }

  if(margeEl){

    margeEl.textContent =
      `Marge estimée : ${euro(marge)}`;

    margeEl.style.color =
      getMargeColor(marge);

  }

}

// =========================
// CRUD
// =========================

function validerAppareil(){

  const appareil =
    document
      .getElementById("atelierNom")
      ?.value
      .trim();

  const achat =
    parseFloat(
      document
        .getElementById("atelierAchat")
        ?.value
    ) || 0;

  const pieces =
    parseFloat(
      document
        .getElementById("atelierPieces")
        ?.value
    ) || 0;

  const frais =
    parseFloat(
      document
        .getElementById("atelierFrais")
        ?.value
    ) || 0;

  const vente =
    parseFloat(
      document
        .getElementById("atelierVente")
        ?.value
    ) || 0;

  const statut =
    document
      .getElementById("atelierStatut")
      ?.value || "encours";

  // validation
  if(
    !appareil ||
    [achat, pieces, frais, vente].some(value => !finiteFinance(value) || value < 0) || (statut === "vendu" && vente <= 0)
  ){

    showToast?.("Valeurs invalides");

    return;

  }

  return persistAtelier([...window.atelier, {id: financeId(), appareil, achat, pieces, frais,
    vente, statut, date: getMoisBudget()}], "Appareil ajouté");
}

function voirDetailsAppareil(index){

  const a =
    window.atelier[index];

  if(!a) return;

  const marge =
    calculMarge(a);

  const coutTotal =
    calculCoutTotal(a);

  openModal(`

    ${getAppareilIcon(a.appareil)}
    ${escapeFinance(a.appareil)}

  `, `

    <div class="atelier-detail-grid">

      <div>
        Achat :
        ${euro(a.achat)}
      </div>

      <div>
        Pièces :
        ${euro(a.pieces)}
      </div>

      <div>
        Frais :
        ${euro(a.frais || 0)}
      </div>

      <div>
        Coût total :
        ${euro(coutTotal)}
      </div>

      <div>
        Vente :
        ${euro(a.vente)}
      </div>

      <div>
        Marge :
        <span style="
          color:${getMargeColor(marge)};
          font-weight:700;
        ">
          ${euro(marge)}
        </span>
      </div>

      <div>
        Date :
        ${formatMois(a.date)}
      </div>

      <div
        class="
          atelier-badge

          ${
            a.statut === "vendu"

              ? "badge-vendu"

              : a.statut === "repare"

              ? "badge-repare"

              : "badge-encours"
          }
        "
      >

        ${
          a.statut === "vendu"

            ? "Vendu"

            : a.statut === "repare"

            ? "Réparé"

            : "En cours"
        }

      </div>

    </div>

    <button
      id="btnModifierAppareil"
      class="modal-button"
    >
      Modifier
    </button>

    <button
      id="btnDeleteAppareil"
      class="modal-button delete-modal-btn"
    >
      Supprimer
    </button>

  `);

  // modifier
  document
    .getElementById("btnModifierAppareil")
    ?.addEventListener("click", () => {

      modifierAppareil(index);

    });

  // supprimer
  document
    .getElementById("btnDeleteAppareil")
    ?.addEventListener("click", () => {

      supprimerAppareil(a);

    });

}

// =========================
// MODIFIER
// =========================

function modifierAppareil(index){

  const a =
    window.atelier[index];

  if(!a) return;

  openModal("Modifier appareil", `

    <input
      id="editAtelierNom"
      class="modal-input"
      value="${escapeFinance(a.appareil)}"
    >

    <input
      id="editAtelierAchat"
      class="modal-input"
      type="number"
      inputmode="decimal"
      value="${escapeFinance(a.achat)}"
      placeholder="Prix achat"
    >

    <input
      id="editAtelierPieces"
      class="modal-input"
      type="number"
      inputmode="decimal"
      value="${escapeFinance(a.pieces)}"
      placeholder="Coût pièces"
    >

    <input
      id="editAtelierFrais"
      class="modal-input"
      type="number"
      inputmode="decimal"
      value="${escapeFinance(a.frais || 0)}"
      placeholder="Autres frais"
    >

    <input
      id="editAtelierVente"
      class="modal-input"
      type="number"
      inputmode="decimal"
      value="${escapeFinance(a.vente)}"
      placeholder="Prix vente"
    >
    
    <div
  id="atelierPreview"
  class="atelier-preview"
>

  <div id="previewCoutTotal">
    Coût total : 0 €
  </div>

  <div id="previewMarge">
    Marge estimée : 0 €
  </div>

</div>

    <select
      id="editAtelierStatut"
      class="modal-input"
    >

      <option
        value="encours"
        ${a.statut === "encours" ? "selected" : ""}
      >
        En cours
      </option>

      <option
        value="repare"
        ${a.statut === "repare" ? "selected" : ""}
      >
        Réparé
      </option>

      <option
        value="vendu"
        ${a.statut === "vendu" ? "selected" : ""}
      >
        Vendu
      </option>

    </select>

    <button
      id="btnSaveAppareil"
      class="modal-button"
    >
      Enregistrer
    </button>

  `);

  // focus iPhone
  setTimeout(() => {

    document
      .getElementById("editAtelierNom")
      ?.focus();

  }, 120);

  // save
  updateAtelierPreview("edit");
  
  [
  "editAtelierAchat",
  "editAtelierPieces",
  "editAtelierFrais",
  "editAtelierVente"
].forEach(id => {

  document
    .getElementById(id)
    ?.addEventListener(
      "input",
      () => {

        updateAtelierPreview("edit");

      }
    );

});
  
  document
    .getElementById("btnSaveAppareil")
    ?.addEventListener("click", () => {

      const appareil =
        document
          .getElementById("editAtelierNom")
          ?.value
          .trim();

      const achat =
        parseFloat(
          document
            .getElementById("editAtelierAchat")
            ?.value
        ) || 0;

      const pieces =
        parseFloat(
          document
            .getElementById("editAtelierPieces")
            ?.value
        ) || 0;

      const frais =
        parseFloat(
          document
            .getElementById("editAtelierFrais")
            ?.value
        ) || 0;

      const vente =
        parseFloat(
          document
            .getElementById("editAtelierVente")
            ?.value
        ) || 0;

      const statut =
        document
          .getElementById("editAtelierStatut")
          ?.value || "encours";

      // validation
      if(
        !appareil ||
        [achat, pieces, frais, vente].some(value => !finiteFinance(value) || value < 0) || (statut === "vendu" && vente <= 0)
      ){

        showToast?.("Valeurs invalides");

        return;

      }

      const updated = {...window.atelier[index], appareil, achat, pieces, frais, vente, statut};
      return persistAtelier(window.atelier.map((row, i) => i === index ? updated : row), "Appareil modifié");

    });

}

// =========================
// DELETE
// =========================

function supprimerAppareil(appareil) {
  confirmBalanceDeletion({key:"atelier",id:appareil.id,name:appareil.appareil,
    label:"Supprimer l’appareil",description:"L’achat, les pièces, les frais et la vente de cette fiche seront retirés de l’Atelier.",
    success:"Appareil supprimé."});
}

document.addEventListener(
  "click",
  (e) => {

    if(
      !e.target.closest(".atelier-card")
    ){

      document
        .querySelectorAll(
          ".atelier-card"
        )
        .forEach(c => {

          c.classList.remove(
            "swiped"
          );

          c.querySelector(
            ".atelier-content"
          )?.classList.remove(
            "swiped"
          );

        });

    }

  }
);