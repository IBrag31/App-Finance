  // 🔥 INIT GLOBAL SAFE (CRITIQUE)
  window.revenusDetail = [];
  window.depensesDetail = [];
  window.epargneHistorique = [];
  window.especes = 0;
  window.atelier = [];
  window.categorieActive = null;

  window.moisSelectionne =
  new Date()
    .toISOString()
    .slice(0,7);

  // =========================
  // MOIS GLOBAL
  // =========================

  function getMoisBudget(){

    return (

      window.moisSelectionne ||

      new Date()
        .toISOString()
        .slice(0,7)

    );

  }

  function getMoisActuel(){

    return new Date()
      .toISOString()
      .slice(0,7);

  }

  // =========================
  // OUTILS DATES
  // =========================

  function getMoisFromDate(date){

    if(!date) return "";

    const propre = String(date).trim();

    // Format Apple Pay :
    // 14/07/2026 12:31

    if(propre.includes("/")){

      const [jour, mois, annee] =
        propre.split(" ")[0].split("/");

      return `${annee}-${mois}`;

    }

    // Format ISO :
    // 2026-07-14

    return propre.slice(0,7);

  }

  function getDateAujourdhui(){

    return new Date()
      .toISOString()
      .slice(0,10);

  }

  function changerMois(direction){

    const [annee, mois] =
      window.moisSelectionne
        .split("-")
        .map(Number);

    const date =
      new Date(
        annee,
        mois - 1 + direction,
        1
      );

    window.moisSelectionne =

      `${date.getFullYear()}-${
        String(
          date.getMonth() + 1
        ).padStart(2,"0")
      }`;

    refreshApp();

  }

  // =========================
  // DATA CENTRALISÉE
  // =========================

  function normalizeFinanceLegacy(data){
    const normalized = {...data};
    const transform = (key, fn) => {
      if (data[key]) normalized[key] = JSON.stringify(JSON.parse(data[key]).map(fn));
    };
    transform("depensesDetail", row => {
      if (row.categorie === "CB") {
        row.type = "CB";
        row.categorie = detecterCategorie(row.nom);
      }
      if (row.type === "CB" && getMoisFromDate(row.date)) row.mois = getMoisFromDate(row.date);
      return row;
    });
    transform("revenusDetail", row => {
      if (row.moisBudget) return row;
      row.moisBudget = row.mois;
      if (/^\d{4}-\d{2}$/.test(row.mois) && /^salaire/i.test((row.nom || "").trim())) {
        const [year, month] = row.mois.split("-").map(Number);
        row.moisBudget = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
      }
      return row;
    });
    transform("epargneHistorique", row => ({...row, type: row.type || "versement"}));
    transform("atelier", row => ({frais: 0, statut: "encours", ...row}));
    return normalized;
  }

  function loadAll(){
    for (const key of ["revenusDetail", "depensesDetail", "epargneHistorique", "atelier"]) {
      window[key] = JSON.parse(financeStore.getItem(key) || "[]");
    }
    window.especes = JSON.parse(financeStore.getItem("especes") || "0");
    window.objectifsEpargne = JSON.parse(financeStore.getItem("finance_objectifs_epargne") || "[]");
    window.categoriesPersonnalisees = JSON.parse(financeStore.getItem("categoriesFinance") || "[]");
  }

  function saveAll(){
    return financeStore.write({
      revenusDetail: JSON.stringify(window.revenusDetail),
      depensesDetail: JSON.stringify(window.depensesDetail),
      epargneHistorique: JSON.stringify(window.epargneHistorique),
      finance_objectifs_epargne: JSON.stringify(window.objectifsEpargne),
      especes: String(window.especes || 0),
      atelier: JSON.stringify(window.atelier)
    });
  }

  // =========================
  // REFRESH GLOBAL
  // =========================

  function refreshApp(){
    
    updateTodayDate();

    loadAll();
    renderFinancePlanner();

    // sécurité
    if(!Array.isArray(window.revenusDetail)){
      window.revenusDetail = [];
    }

    if(!Array.isArray(window.depensesDetail)){
      window.depensesDetail = [];
    }

    if(!Array.isArray(window.epargneHistorique)){
      window.epargneHistorique = [];
    }

    if(!Array.isArray(window.atelier)){
      window.atelier = [];
    }

  // render modules

  renderRevenusPage?.();

  renderDepensesPage?.();

  renderStatsCategories?.();

  renderEpargneHistorique?.();

  renderEpargneMois?.();

  renderObjectifsEpargne?.();

  renderEspeces?.();

  renderAtelier?.();

  renderCategoriesFinance?.();

  // dashboard
  renderDashboard();

  }

  // =========================
  // UTILS
  // =========================

  function euro(n){
    if (balanceState.masked) return "•••• €";

    return Number(n || 0)
      .toLocaleString("fr-FR",{

        minimumFractionDigits:2,

        maximumFractionDigits:2

      }) + " €";

  }

  function euroShort(n){
    if (balanceState.masked) return "•••• €";

    return Math.round(n || 0) + " €";

  }

  function setText(id, value){

    const el =
      document.getElementById(id);

    if(el){
      el.innerText = value;
    }

  }

  // =========================
  // DATE DU JOUR
  // =========================

  function updateTodayDate(){

    const el =
      document.getElementById("todayDate");

    if(!el) return;

    const date = new Date();

    el.textContent =
      date.toLocaleDateString(
        "fr-FR",
        {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric"
        }
      );

  }

  // =========================
  // CATEGORIES FINANCE
  // =========================

  window.CATEGORIES_FINANCE = [

    "🏠 Logement",
    "⚡ Énergie",
    "🌐 Réseau",
    "🚗 Automobile",
    "⛽ Carburant",
    "🛒 Courses",
    "🍽️ Restauration",
    "🛍️ Shopping",
    "📱 Abonnements",
    "🎮 Loisirs",
    "🏥 Santé",
    "🐱 Animaux",
    "🔧 Maison",
    "💰 Banque",
    "🏛️ Impôts & Taxes",
    "📦 Autre"

  ];

  try{

    window.categoriesPersonnalisees =
      JSON.parse(
        financeStore.getItem(
          "categoriesFinance"
        )
      ) || [];

  }catch{

    window.categoriesPersonnalisees = [];

  }

  window.getCategoriesFinance = () => [
    ...window.CATEGORIES_FINANCE,
    ...window.categoriesPersonnalisees
  ];

  window.saveCategoriesFinance = () => {

    financeStore.setItem(
      "categoriesFinance",
      JSON.stringify(
        window.categoriesPersonnalisees
      )
    );

  };

  // =========================
  // DETECTION CATEGORIES
  // =========================

  function detecterCategorie(nom){

    const n =
      String(nom || "")
        .toLowerCase();

    // 🏠 LOGEMENT
    if(
      n.includes("loyer") ||
      n.includes("foncia") ||
      n.includes("orpi")
    ){
      return "🏠 Logement";
    }

    // ⚡ ENERGIE
    if(
      n.includes("edf") ||
      n.includes("engie") ||
      n.includes("total energies electricite") ||
      n.includes("eni")
    ){
      return "⚡ Énergie";
    }

    // 🌐 TELECOM
    if(
      n.includes("bouygues") ||
      n.includes("orange") ||
      n.includes("sfr") ||
      n.includes("free")
    ){
      return "🌐 Réseau";
    }

    // 🚗 AUTOMOBILE
    if(
      n.includes("norauto") ||
      n.includes("feu vert") ||
      n.includes("controle technique") ||
      n.includes("midas")
    ){
      return "🚗 Automobile";
    }

    // ⛽ CARBURANT
    if(
      n.includes("total") ||
      n.includes("shell") ||
      n.includes("esso") ||
      n.includes("avia")
    ){
      return "⛽ Carburant";
    }

    // 🛒 COURSES
    if(
      n.includes("carrefour") ||
      n.includes("leclerc") ||
      n.includes("intermarche") ||
      n.includes("lidl") ||
      n.includes("aldi") ||
      n.includes("auchan") ||
      n.includes("super u")
    ){
      return "🛒 Courses";
    }

    // 🍽️ RESTAURATION
    if(
      n.includes("restaurant") ||
      n.includes("pizzeria") ||
      n.includes("burger") ||
      n.includes("mcdonald") ||
      n.includes("kfc") ||
      n.includes("la mie de pain") ||
      n.includes("boulangerie")
    ){
      return "🍽️ Restauration";
    }

    // 🛍️ SHOPPING
    if(
      n.includes("amazon") ||
      n.includes("fnac") ||
      n.includes("darty") ||
      n.includes("ikea") ||
      n.includes("action")
    ){
      return "🛍️ Shopping";
    }
    
    // 📱 ABONNEMENTS

  if(

    n.includes("netflix") ||

    n.includes("spotify") ||

    n.includes("disney") ||

    n.includes("disney+") ||

    n.includes("prime video") ||

    n.includes("amazon prime") ||

    n.includes("youtube") ||

    n.includes("apple one") ||

    n.includes("icloud") ||

    n.includes("google one") ||

    n.includes("canal+") ||

    n.includes("game pass") ||

    n.includes("playstation") ||

    n.includes("ps plus") ||

    n.includes("xbox")

  ){

    return "📱 Abonnements";

  }

    // 🎮 LOISIRS
    if(
      n.includes("netflix") ||
      n.includes("spotify") ||
      n.includes("disney") ||
      n.includes("steam") ||
      n.includes("cinema")
    ){
      return "🎮 Loisirs";
    }

    // 🏥 SANTE
    if(
      n.includes("pharmacie") ||
      n.includes("dentiste") ||
      n.includes("medecin") ||
      n.includes("docteur")
    ){
      return "🏥 Santé";
    }

    // 🐱 ANIMAUX
    if(
      n.includes("maxi zoo") ||
      n.includes("veterinaire") ||
      n.includes("croquettes")
    ){
      return "🐱 Animaux";
    }

    // 🔧 BRICOLAGE
    if(
      n.includes("leroy merlin") ||
      n.includes("castorama") ||
      n.includes("brico depot") ||
      n.includes("manomano")
    ){
      return "🏠 Maison";
    }

    // 💰 BANQUE
    if(
      n.includes("credit agricole") ||
      n.includes("banque populaire") ||
      n.includes("caisse epargne") ||
      n.includes("frais bancaires")
    ){
      return "💰 Banque";
    }

    // 🏛️ IMPOTS
    if(
      n.includes("dgfip") ||
      n.includes("impots") ||
      n.includes("taxe fonciere")
    ){
      return "🏛️ Impôts & Taxes";
    }

    return "📦 Autre";

  }

  function getStatsCategories(){

    const stats = Object.create(null);

    financeExternal(window.depensesDetail).forEach(d => {

      // Les transactions Apple Pay ne comptent
      // que pour le mois sélectionné
      if(
        d.type === "CB" &&
        d.mois !== getMoisBudget()
      ){
        return;
      }

      const categorie =
        d.categorie || "📦 Autre";

      const montant = budgetExpenseAmount(d);

      if(!stats[categorie]){
        stats[categorie] = 0;
      }

      stats[categorie] += montant;

    });

    return stats;

  }

  function renderStatsCategories(){

    const container =
      document.getElementById(
        "statsCategories"
      );

    if(!container) return;

    const stats =
      getStatsCategories();

    const total =
    calculTotalDepensesMois();

    container.innerHTML = "";

    Object.entries(stats)

      .sort((a,b) => b[1] - a[1])

      .forEach(([categorie,montant]) => {

        const ratio =
          total > 0

            ? (
                montant / total * 100
              ).toFixed(1)

            : 0;

          container.insertAdjacentHTML("beforeend", `

    <div
      class="stats-row"
      role="button" tabindex="0"
    >

      <div>
        <strong>${escapeFinance(categorie)}</strong>
      </div>

      <div>
        ${euro(montant)}
      </div>

      <div class="stats-ratio">
        ${ratio} %
      </div>

      <div class="stats-arrow">
        ›
      </div>

    </div>

  `);
          const row = container.lastElementChild;
          row.onclick = () => ouvrirCategorie(categorie);
          row.onkeydown = event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              ouvrirCategorie(categorie);
            }
          };
      });
  }

  function ouvrirCategorie(categorie){

    const depenses =
    financeExternal(window.depensesDetail).filter(d => {

      if(
        d.type === "CB" &&
        d.mois !== getMoisBudget()
      ){
        return false;
      }

      return d.categorie === categorie;

    });

    let html = "";

    depenses.forEach(d => {

      html += `

        <div
          style="
            padding:10px 0;
            border-bottom:1px solid rgba(255,255,255,.08);
          "
        >

          <div>${escapeFinance(d.nom)}</div>

          <div
            style="
              opacity:.7;
              font-size:12px;
            "
          >
            ${euro(d.montant)}
          </div>

        </div>

      `;

    });

    openModal(

      categorie,

      html || "<p>Aucune dépense</p>"

    );

  }

  // =========================
  // COULEURS
  // =========================

  function getDepenseColor(value, objectif){

    if(!objectif || objectif <= 0){
      return "#f97316";
    }

    const ratio = value / objectif;

    if(ratio < 0.8){
      return "#22c55e";
    }

    if(ratio <= 1){
      return "#f97316";
    }

    return "#ef4444";

  }

  function getRevenusColor(){

    return "#22c55e";

  }

  function getEpargneColor(){

    return "#3b82f6";

  }

  // =========================
  // BARRES
  // =========================

  function updateBar(
    id,
    value,
    objectif,
    type
  ){

    const el =
      document.getElementById(id);

    if(!el) return;

    const percent =
      objectif
        ? (value / objectif) * 100
        : 0;
        
        if(!objectif){

    el.style.width = "0%";

    return;

  }

    el.style.width =
      Math.min(percent, 100) + "%";

    if(type === "depense"){
    el.style.background =
      getDepenseColor(
        value,
        objectif
      );
  }

    if(type === "epargne"){
      el.style.background =
        getEpargneColor();
    }

    if(type === "revenus"){
      el.style.background =
        getRevenusColor();
    }

  }

  // =========================
  // BUDGET
  // =========================

  function updateBudget(){

    const mois =
      getMoisBudget();

    const revenus =
    typeof getRevenusDuMois === "function"
      ? getRevenusDuMois(mois)
      : 0;

    const depenses =

    typeof calculTotalDepensesMois === "function"

      ? calculTotalDepensesMois()

      : 0;

    const epargneTotale =
    getTotalEpargne() + window.especes;

    const epargneMois =
      getEpargneDuMois(mois);

    // label mois
  const moisLabel =
    formatMois?.(mois);

  setText(
    "revenusDashboardMois",
    moisLabel || "Ce mois"
  );

  setText(
    "moisGlobalLabel",
    formatMois(mois)
  );
    
    

    // objectifs
    const objectifDepenses =
    Number(
      financeStore.getItem(
        "objectifDepenses"
      )
    ) || 0;

  const objectifEpargne =
    Number(
      financeStore.getItem(
        "objectifEpargne"
      )
    ) || 0;

  const objectifRevenus =
    Number(
      financeStore.getItem(
        "objectifRevenus"
      )
    ) || 0;

    // =========================
    // TEXTES
    // =========================

    setText(
    "budgetRevenusText",
    objectifRevenus > 0
      ? `${Math.round(revenus)} / ${objectifRevenus} €`
      : "Non défini"
  );

  setText(
    "budgetDepensesText",
    objectifDepenses > 0
      ? `${Math.round(depenses)} / ${objectifDepenses} €`
      : "Non défini"
  );

  setText(
    "budgetEpargneText",
    objectifEpargne > 0
      ? `${Math.round(epargneTotale)} / ${objectifEpargne} €`
      : "Non défini"
  );

    // =========================
    // BARRES
    // =========================

    updateBar(
      "budgetDepensesBar",
      depenses,
      objectifDepenses,
      "depense"
    );

    updateBar(
      "budgetEpargneBar",
      epargneTotale,
      objectifEpargne,
      "epargne"
    );

    updateBar(
      "budgetRevenusBar",
      revenus,
      objectifRevenus,
      "revenus"
    );

    // =========================
    // COULEURS
    // =========================

    const depColor =
    getDepenseColor(
      depenses,
      objectifDepenses
    );

    document
      .getElementById("budgetDepensesText")
      ?.style.setProperty(
        "color",
        depColor
      );

    document
      .getElementById("budgetRevenusText")
      ?.style.setProperty(
        "color",
        getRevenusColor()
      );

    document
      .getElementById("budgetEpargneText")
      ?.style.setProperty(
        "color",
        getEpargneColor()
      );

    document
      .getElementById("depensesDisplay")
      ?.style.setProperty(
        "color",
        depColor
      );

    document
      .getElementById("revenusDisplay")
      ?.style.setProperty(
        "color",
        getRevenusColor()
      );

    document
      .getElementById("epargneMoisDisplay")
      ?.style.setProperty(
        "color",
        getEpargneColor()
      );

    // =========================
    // VALEURS
    // =========================

    setText(
      "revenusDisplay",
      euro(revenus)
    );

    setText(
      "depensesDisplay",
      euro(depenses)
    );

    setText(
    "epargneMoisDisplay",
    euro(epargneTotale)
  );

    setText(
      "epargneMoisPage",
      euro(epargneMois)
    );

    setText(
      "epargneTotalePage",
      euro(epargneTotale)
    );

    // style épargne
    const ep =
      document.getElementById(
        "epargneTotalePage"
      );

    if(ep){

      ep.style.color = "#3b82f6";

      ep.style.fontSize = "28px";

      ep.style.fontWeight = "700";

    }

  }

  // =========================
  // DASHBOARD
  // =========================

  function renderDashboard(){

    updateBudget();
    renderBalanceSummary();

  }

  function loadBudgetSettings(){

    const revenus =
      financeStore.getItem(
        "objectifRevenus"
      );

    const depenses =
      financeStore.getItem(
        "objectifDepenses"
      );

    const epargne =
      financeStore.getItem(
        "objectifEpargne"
      );

    const revenusInput =
      document.getElementById(
        "objectifRevenus"
      );

    const depensesInput =
      document.getElementById(
        "objectifDepenses"
      );

    const epargneInput =
      document.getElementById(
        "objectifEpargne"
      );

    if(revenusInput){
    revenusInput.value =
      revenus === "0"
        ? ""
        : revenus || "";
  }

  if(depensesInput){
    depensesInput.value =
      depenses === "0"
        ? ""
        : depenses || "";
  }

  if(epargneInput){
    epargneInput.value =
      epargne === "0"
        ? ""
        : epargne || "";
  }

  }

  // =========================
  // INIT
  // =========================

  window.addEventListener("DOMContentLoaded", async () => {
    try {
      await financeStore.open();
      initFinanceBeta();
      initBalanceUI();
      loadAll();
      loadBudgetSettings();
      loadThemeSettings();
      document.getElementById("addCategorieBtn").addEventListener("click", ajouterCategorieFinance);
      window.initUI?.();
      showSection("resume");
      refreshApp();
      document.getElementById("finance-shell").inert = false;
    } catch (error) {
      showFinanceError(error);
    }
  });

  async function resetApp(){
    if (financeDemoMode) return resetFinanceDemo();
    if (!confirm("Réinitialiser les données Finance de cet appareil ?")) return;
    const empty = Object.fromEntries(Object.keys(financeLists).map(key => [key, "[]"]));
    try {
      await financeStore.write({...empty, especes: "0", objectifRevenus: "0",
        objectifDepenses: "0", objectifEpargne: "0", finance_theme: "auto"}, true);
      loadBudgetSettings();
      loadThemeSettings();
      refreshApp();
      showToast("Données réinitialisées");
    } catch (error) {
      showFinanceError(error);
    }
  }

  // =========================
  // PWA
  // =========================

  if ("serviceWorker" in navigator) {

    window.addEventListener(
      "load",
      async () => {

        try {

          const registration =

            await navigator
              .serviceWorker
              .register(
                "./service-worker.js"
              );

          console.log(
            "✅ Service Worker actif :",
            registration.scope
          );

        } catch (error) {

          console.error(
            "❌ Erreur Service Worker :",
            error
          );

        }

      }
    );

  }

  function saveBudgetSettings(){

    const revenus =
      Number(
        document.getElementById(
          "objectifRevenus"
        )?.value
      );

    const depenses =
      Number(
        document.getElementById(
          "objectifDepenses"
        )?.value
      );

    const epargne =
      Number(
        document.getElementById(
          "objectifEpargne"
        )?.value
      );

    financeStore.write({
      objectifRevenus: String(revenus || 0),
      objectifDepenses: String(depenses || 0),
      objectifEpargne: String(epargne || 0)
    });

    updateBudget?.();

    refreshApp?.();

    showToast?.(
      "🎯 Objectifs enregistrés"
    );

  }

  function loadThemeSettings(){

    const theme =
      financeStore.getItem("finance_theme")
      || "auto";

    const auto =
      document.getElementById("themeAuto");

    const light =
      document.getElementById("themeLight");

    if(!auto || !light) return;

    auto.checked =
      theme === "auto";

    light.checked =
    theme === "light";

  light.disabled =
    auto.checked;

    applyTheme(theme);

  }

  function toggleThemeAuto(){

    const auto =
      document.getElementById("themeAuto");

    const light =
      document.getElementById("themeLight");

    if(auto.checked){

      financeStore.setItem(
        "finance_theme",
        "auto"
      );

      light.disabled = true;

      applyTheme("auto");

    }else{

      light.disabled = false;

      financeStore.setItem(
        "finance_theme",
        "dark"
      );

      applyTheme("dark");

    }

  }

  function toggleThemeLight(){

    const light =
      document.getElementById("themeLight");

    const auto =
      document.getElementById("themeAuto");

    auto.checked = false;

    light.disabled = false;

    financeStore.setItem(
      "finance_theme",
      light.checked
        ? "light"
        : "dark"
    );

    applyTheme(
      light.checked
        ? "light"
        : "dark"
    );

  }

  function applyTheme(theme){

    if(theme === "auto"){

      theme =
        window.matchMedia(
          "(prefers-color-scheme: light)"
        ).matches
          ? "light"
          : "dark";

    }

    document.body.classList.remove(
      "theme-light",
      "theme-dark"
    );

    document.body.classList.add(
      theme === "light"
        ? "theme-light"
        : "theme-dark"
    );

  }

  window.matchMedia(
    "(prefers-color-scheme: light)"
  ).addEventListener(
    "change",
    () => {

      const theme =
        financeStore.getItem(
          "finance_theme"
        );

      if(theme === "auto"){

        applyTheme("auto");

      }

    }
  );

  function ajouterCategorieFinance(){

    const nom =
      prompt(
        "Nom de la catégorie"
      );

    if(!nom) return;

    const categorie =
      nom.trim();

    if(
      window.getCategoriesFinance()
        .includes(categorie)
    ){

      showToast?.(
        "⚠️ Catégorie existante"
      );

      return;

    }

    window.categoriesPersonnalisees.push(
      categorie
    );

    saveCategoriesFinance();

    refreshApp();

    showToast?.(
      "✅ Catégorie ajoutée"
    );

  }

  function supprimerCategorieFinance(index){

    if(
      !confirm(
        "Supprimer cette catégorie ?"
      )
    ){
      return;
    }

    window.categoriesPersonnalisees.splice(
      index,
      1
    );

    saveCategoriesFinance();

    refreshApp();

    showToast?.(
      "🗑️ Catégorie supprimée"
    );

  }

  function renderCategoriesFinance(){

    const container =
      document.getElementById(
        "categoriesList"
      );

    if(!container) return;

    container.innerHTML = "";

    window.categoriesPersonnalisees
      .forEach((cat,index) => {

        container.innerHTML += `

          <div
            style="
              display:flex;
              justify-content:space-between;
              align-items:center;
              padding:10px 0;
            "
          >

            <span>${escapeFinance(cat)}</span>

            <button
              onclick="
                supprimerCategorieFinance(${index})
              "
              class="delete-btn"
            >
              ✕
            </button>

          </div>

        `;

      });

  }

  // =========================
  // DETAIL CATEGORIE
  // =========================

  function ouvrirCategorieDepenses(categorie){

    window.categorieActive = categorie;

    renderCategorieDetail();

    showSection("categorie-detail");

  }

  function renderCategorieDetail(){

    const container =
      document.getElementById(
        "categorieDetailList"
      );

    const titre =
      document.getElementById(
        "categorieTitre"
      );

    if(!container || !titre) return;

    titre.textContent =
      window.categorieActive;

    const liste =
    getDepensesDuMois().filter(
      d => d.categorie === window.categorieActive
    );

    container.innerHTML = "";

    let total = 0;

    liste.forEach(d => {

      total += Number(d.montant) || 0;

      const index =
        window.depensesDetail.indexOf(d);

      container.innerHTML += `

        <div
          class="depense-row"
          onclick="modifierDepense(${index})"
        >

          <div class="depense-content">

            <div style="flex:1">

              <div>${escapeFinance(d.nom)}</div>

              <div style="
                opacity:.6;
                font-size:13px;
                margin-top:4px;
              ">
                ${euro(d.montant)}
              </div>

            </div>

          </div>

        </div>

      `;

    });

    container.innerHTML += `

      <div style="
        text-align:center;
        margin-top:20px;
        font-weight:700;
        font-size:18px;
      ">

        Total : ${euro(total)}

      </div>

    `;

  }

  function getDepensesDuMois(){

    return financeExternal(window.depensesDetail).filter(d => {

      // CB
      if(d.type === "CB"){

        const mois =
          d.mois ||
          getMoisFromDate(d.date);

        return mois === getMoisBudget();

      }

      // Fixes / variables
      return true;

    });

  }
