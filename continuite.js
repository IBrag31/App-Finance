"use strict";

const balanceActionIcons = {
  add:["Ajouter",'<path d="M12 5v14M5 12h14"/>'],
  previous:["Précédent",'<path d="m15 5-7 7 7 7"/>'],
  next:["Suivant",'<path d="m9 5 7 7-7 7"/>'],
  reorder:["Réorganiser",'<path d="M5 6h14M5 12h14M5 18h14"/>'],
  calendar:["Calendrier",'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>'],
  filter:["Filtrer",'<path d="M4 5h16M7 12h10M10 19h4"/>']
};
const continuityIcons = {
  search: ['Rechercher', '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'],
  in: ['Entrée', '<path d="M12 3v13m-5-5 5 5 5-5M4 20h16"/>'],
  out: ['Sortie', '<path d="M12 17V4m-5 5 5-5 5 5M4 20h16"/>'],
  progress: ['Progression', '<path d="M3 5h18M3 12h18M3 19h18" opacity=".4"/><path d="M3 5h14M3 12h9M3 19h5" stroke-width="3"/>'],
  cash: ['Espèces', '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2"/>'],
  edit: ['Modifier', '<path d="m15 4 5 5-11 11H4v-5zM13 6l5 5"/>'],
  people: ['Dépense commune', '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>'],
  wallet: ['Portefeuille', '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6"/>'],
  home: ['Logement', '<path d="m3 10 9-7 9 7v10H3z M9 20v-6h6v6"/>'],
  bolt: ['Énergie', '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>'],
  bag: ['Achats', '<path d="M4 8h16l1 13H3zM8 9V7a4 4 0 0 1 8 0v2"/>'],
  car: ['Transport', '<path d="m3 14 2-6h14l2 6v5H3zM3 14h18M6 17h1m10 0h1"/>'],
  heart: ['Santé', '<path d="M12 20 4 12C-1 6 8 2 12 8c4-6 13-2 8 4z"/>'],
  device: ['Appareil', '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 19h4"/>'],
  tools: ['Atelier', '<path d="m15 4 5 5-11 11H4v-5zM13 6l5 5"/>'],
  save: ['Épargne', '<path d="M4 11a7 7 0 0 1 11-5l4-2v5l2 2v4h-3l-2 2v3h-3v-2H8v2H5v-4a6 6 0 0 1-1-5zm0 1H3a2 2 0 0 1 0-4m6-1h4m4 4h.01"/>'],
  chart: ['Analyses', '<path d="M4 3v17h17M8 15l4-5 4 3 5-6"/>'],
  wifi: ['Internet et téléphonie', '<path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0m-9 4a4 4 0 0 1 6 0"/><circle cx="12" cy="21" r="1"/>'],
  fuel: ['Carburant', '<path d="M3 22h12M5 22V4h8v18M5 10h8m0 4h3v4a2 2 0 0 0 4 0V9l-3-3"/>'],
  cart: ['Courses', '<path d="M3 4h3l3 11h10l2-8H7"/><circle cx="10" cy="20" r="1"/><circle cx="19" cy="20" r="1"/>'],
  restaurant: ['Restauration', '<path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-3 2-4 5-4 10h4"/>'],
  cycle: ['Abonnements', '<path d="M3 10a9 9 0 0 1 15-5l3 3m0-5v5h-5m5 6a9 9 0 0 1-15 5l-3-3m0 5v-5h5"/>'],
  bank: ['Banque', '<path d="m3 9 9-5 9 5H3m0 11h18M6 12v5m6-5v5m6-5v5"/>'],
  tax: ['Impôts et taxes', '<path d="M5 3h10l4 4v14H5zM9 10h6m-6 4h6m-6 4h4"/>'],
  credit: ['Financements', '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/>'],
  plane: ['Vacances', '<path d="m3 12 8 1 6-9h3l-3 9 4 2v3l-6-2-4 4H8l2-5-7-1z"/>'],
  hotel: ['Hôtels', '<path d="M3 20V7m18 13v-7H3m3 0V9h5v4m0-3h8a2 2 0 0 1 2 2"/>'],
  toll: ['Péages', '<path d="M4 21V8h4v13m0-12 12 5 1-3L9 6m5 4-1 3"/>'],
  pet: ['Animaux', '<path d="M8 16c2-5 6-5 8 0 5 5-13 5-8 0z"/><circle cx="6" cy="11" r="1.5"/><circle cx="10" cy="7" r="1.5"/><circle cx="14" cy="7" r="1.5"/><circle cx="18" cy="11" r="1.5"/>'],
  folder: ['Catégorie', '<path d="M3 6h7l2 3h9v11H3z"/>'],
  history: ['Historique', '<path d="M3 12a9 9 0 1 1 3 7m-3-7V5m0 7h7m2-5v5l4 2"/>']
};

function balanceIcon(name) {
  return `<svg class="balance-category-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(balanceActionIcons[name] || continuityIcons[name] || continuityIcons.folder)[1]}</svg>`;
}

function balancePlainLabel(label) {
  return String(label ?? "").replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").trim() || String(label ?? "");
}

function financeCategoryIcon(category) {
  const saved = JSON.parse(financeStore.getItem("finance_category_icons") || "[]").find(row => row.nom === category);
  if (saved) return saved.icone;
  const normalized = financeLabel(category);
  return Object.entries({
    home: /logement|loyer|maison/, bolt: /energie|electricite|edf|gaz/, wifi: /internet|telephon|reseau|fibre/,
    fuel: /carburant|essence|gazole/, toll: /peage|autoroute/, car: /auto|transport|voiture/,
    cart: /course|supermarche|alimentation/, restaurant: /restaur|cafe|repas/, bag: /shopping|vetement|achat/,
    cycle: /abonnement/, tax: /impot|taxe/, credit: /financ|credit|pret/, bank: /banque/,
    device: /electron|appareil|informatique/, hotel: /hotel|hebergement/, plane: /vacance|voyage/,
    tools: /bricolage|travaux/, heart: /sante|pharmacie/, pet: /animau|veterinaire/
  }).find(([, pattern]) => pattern.test(normalized))?.[0] || "folder";
}

function editFinanceCategoryIcon(category) {
  const icon = financeCategoryIcon(category);
  financePlannerForm("Icône de " + balancePlainLabel(category), `
    <label>Icône <select name="icone" class="modal-input">${Object.entries(continuityIcons).map(([key, item]) =>
      `<option value="${key}" ${key === icon ? "selected" : ""}>${item[0]}</option>`).join("")}</select></label>`,
  async data => {
    const rows = JSON.parse(financeStore.getItem("finance_category_icons") || "[]");
    const previous = rows.find(row => row.nom === category);
    await financeStore.write({finance_category_icons: JSON.stringify([...rows.filter(row => row.nom !== category),
      {id: previous?.id || financeId(), nom: category, icone: data.get("icone")}])});
  });
}

function financeCashHistory() {
  return JSON.parse(financeStore.getItem("finance_cash_history") || "[]");
}

function financeCashChange(current, mode, amount) {
  if (!finiteFinance(amount) || Number(amount) < 0 || !["solde", "ajout", "retrait"].includes(mode) ||
    (mode !== "solde" && budgetCents(amount) <= 0)) throw Error("Montant invalide.");
  const old = budgetCents(current);
  const cents = budgetCents(amount);
  const next = mode === "solde" ? cents : old + (mode === "ajout" ? cents : -cents);
  if (!Number.isSafeInteger(next) || next < 0) throw Error("Le solde des espèces serait négatif ou invalide.");
  return {delta: next - old, solde: next};
}

function editEspeces(mode = "solde") {
  const title = {solde: "Modifier le solde d’espèces", ajout: "Ajouter des espèces", retrait: "Retirer des espèces"}[mode];
  financePlannerForm(title, `
    <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0" required value="${mode === "solde" ? escapeFinance(window.especes) : ""}"></label>
    <label>Motif <input class="modal-input" name="motif" maxlength="160"></label>`,
  async data => {
    const next = financeCashChange(financeStore.getItem("especes") || "0", mode, data.get("montant"));
    if (!next.delta) return;
    const history = [...financeCashHistory(), {id: financeId(), date: getDateAujourdhui(), type: mode, motif: data.get("motif").trim(), ...next}];
    await financeStore.write({especes: String(next.solde / 100), finance_cash_history: JSON.stringify(history)});
  });
}

function balanceBankSavings() {
  const data = financeFlowData();
  const date = getDateAujourdhui();
  return financeAccounts().filter(row => row.usage === "epargne" && financePersonal(row)).map(account => ({
    account, actual: budgetForecast({...data, account, asOf: date, through: date})?.real
  }));
}

function balanceSavingsTotal() {
  const accounts = balanceBankSavings();
  return accounts.reduce((sum, item) => sum + (item.actual ?? 0), budgetCents(window.especes)) / 100;
}

function renderContinuitySavings() {
  const list = document.getElementById("balance-savings-accounts");
  const cash = document.getElementById("balance-cash-history");
  const accounts = balanceBankSavings();
  const lepCards = document.getElementById("balance-lep-cards");
  lepCards.replaceChildren();
  list.replaceChildren();
  cash.replaceChildren();
  if (!accounts.length) plannerRowFinance(list, "Aucun compte d’épargne configuré", "Ajoutez un livret dans Comptes. Le registre historique reste accessible.", []);
  for (const {account, actual} of accounts) {
    if (account.lep) { renderFinanceLEPCard(lepCards, account, actual); continue; }
    plannerRowFinance(list, account.nom, actual == null ? "Dernier solde renseigné pour une date future" : balanceMoney(actual),
      [["Historique", () => showFinanceAccountMovements(account)],
        ["Versement", () => editFinanceTransfer(null, {destination: account.id, nom: "Versement épargne"})],
        ["Retrait", () => editFinanceTransfer(null, {source: account.id, nom: "Retrait épargne"})],
        ["Activer le suivi LEP", () => editFinanceLEP(account)]]);
  }
  const bank = accounts.reduce((sum, row) => sum + (row.actual ?? 0), 0);
  const liquid = budgetCents(window.especes);
  setText("especesValue", balanceMoney(liquid));
  setText("epargneTotalePage", balanceMoney(bank + liquid));
  setText("balance-savings-bank", balanceMoney(bank));
  setText("balance-savings-cash", balanceMoney(liquid));
  const bar = document.getElementById("balance-savings-bar");
  bar.replaceChildren();
  if (!balanceState.masked) for (const [color, amount] of [["wealth-savings", bank], ["wealth-current", liquid]]) {
    if (amount <= 0) continue;
    const segment = document.createElement("span");
    segment.className = color;
    segment.style.flexGrow = amount;
    bar.append(segment);
  }
  renderBalanceSavingsGoal((bank + liquid) / 100);
  renderBalanceCashHistory(cash);
}

function renderBalanceCashHistory(list, editable = false) {
  const history = financeCashHistory().slice().reverse();
  if (!history.length) plannerRowFinance(list, "Aucune nouvelle opération d’espèces", "Le solde historique est conservé.", []);
  for (const row of history) {
    const name = row.motif || ({solde:"Ajustement",ajout:"Ajout",retrait:"Retrait"}[row.type]);
    plannerRowFinance(list,name,balanceFormatDate(row.date) + " · " + balanceMoney(row.delta) + " · Solde " + balanceMoney(row.solde),
      editable ? [["Supprimer",() => confirmBalanceDeletion({key:"finance_cash_history",id:row.id,name,
        label:"Supprimer le mouvement d’espèces",success:"Mouvement d’espèces supprimé.",
        onCancel:showBalanceCashHistory,onDone:showBalanceCashHistory})]] : []);
  }
}

function showBalanceCashHistory() {
  openModal("Historique des espèces", '<ul class="finance-list" id="balance-cash-modal"></ul>');
  renderBalanceCashHistory(document.getElementById("balance-cash-modal"),true);
}

function renderBalanceSavingsGoal(actual) {
  const target = Number(financeStore.getItem("objectifEpargne") || 0);
  const {percent, progress, remaining} = balanceObjectiveProgress(actual, target);
  const visible = percent != null && !balanceState.masked;
  const note = remaining === 0 ? "Objectif atteint" : remaining < 0
    ? "Objectif dépassé de " + euro(-remaining) : "Reste à épargner · " + euro(remaining);
  document.getElementById("balance-savings-goal").innerHTML = `
    <div class="balance-objective-heading"><strong class="balance-hero-total balance-savings-amount">${euro(actual)}</strong>
      ${visible ? `<strong>${percent} %</strong>` : ""}</div>
    <p>${percent == null ? "Objectif non défini" : "Objectif global · " + euro(target)}</p>
    ${visible ? `<div class="balance-objective-progress"><progress value="${progress}" max="100" aria-label="Progression de l’objectif d’épargne"></progress></div><p>${note}</p>` : ""}`;
}

function financeExpensePeriod(row) {
  return [row.moisBudget, row.mois, financeDate(row)?.slice(0, 7)]
    .find(month => validDateFinance(String(month || "") + "-01")) || "";
}

function balanceAtelierMargins(items) {
  return items.reduce((result, row) => {
    if (row.statut === "vendu") result.realise += calculMarge(row);
    else if (Number(row.vente) > 0) result.potentiel += calculMarge(row);
    return result;
  }, {realise: 0, potentiel: 0});
}

function showAtelierLinks(device) {
  const eligible = rows => financeExternal(rows).filter(row => row.id != null &&
    !window.atelier.some(other => other.id !== device.id && [other.achatTransactionId, other.venteTransactionId].includes(String(row.id))));
  const field = (name, rows) => '<option value="">Aucune transaction</option>' + rows.map(row =>
    `<option value="${escapeFinance(row.id)}" ${String(row.id) === device[name] ? "selected" : ""}>${escapeFinance(row.nom)} · ${euro(row.montant)}</option>`).join("");
  financePlannerForm("Associer les mouvements bancaires", `
    <p>Les associations ne créent aucune transaction ni écriture de solde.</p>
    <label>Achat <select class="modal-input" name="achat">${field("achatTransactionId", eligible(window.depensesDetail))}</select></label>
    <label>Vente <select class="modal-input" name="vente">${field("venteTransactionId", eligible(window.revenusDetail))}</select></label>`,
  async data => {
    const row = window.atelier.find(item => item.id === device.id);
    if (!row) throw Error("Appareil introuvable.");
    row.achatTransactionId = data.get("achat");
    row.venteTransactionId = data.get("vente");
    await saveAll();
  });
}

function renderContinuityAtelier() {
  const margin = balanceAtelierMargins(getAppareilsDuMois());
  setText("atelierRealise", euro(margin.realise));
  setText("atelierPotentiel", euro(margin.potentiel));
  const list = document.getElementById("atelierList");
  if (!getAppareilsDuMois().length && !list.querySelector("button")) {
    list.classList.add("balance-empty");
    list.replaceChildren(document.createTextNode("Aucun appareil pour ce mois."));
    const action = document.createElement("button");
    action.type = "button";
    action.className = "balance-button";
    action.textContent = "Ajouter un appareil";
    action.onclick = openAddAppareil;
    list.append(action);
  } else list.classList.remove("balance-empty");
}

const balanceObjectiveFields = [
  ["objectifRevenus", "Revenus", "wallet", "Objectif mensuel", () => getRevenusDuMois(getMoisBudget()), "revenus"],
  ["objectifDepenses", "Dépenses", "bag", "Plafond mensuel courant", () => calculTotalDepensesMois(), "depenses"],
  ["objectifEpargne", "Épargne", "save", "Objectif global", balanceSavingsTotal, "epargne"]
];

function balanceObjectiveProgress(actual, target) {
  const valid = Number.isFinite(target) && target > 0;
  if (!valid) return {percent: null, progress: 0, remaining: null};
  const ratio = actual / target * 100;
  return {percent: Math.round(ratio), progress: Math.max(0, Math.min(100, ratio)),
    remaining: (budgetCents(target) - budgetCents(actual)) / 100};
}

function renderBalanceObjectives() {
  const list = document.getElementById("balance-objectives-list");
  document.getElementById("balance-objectives-month").textContent = balanceMonthLabel(getMoisBudget());
  list.replaceChildren();
  for (const [key, title, icon, caption, calculate, route] of balanceObjectiveFields) {
    const actual = calculate(), target = Number(financeStore.getItem(key) || 0);
    const metric = balanceObjectiveProgress(actual, target);
    const row = document.createElement("article");
    row.className = "balance-objective";
    row.dataset.objective = key;
    const surplus = metric.remaining != null && metric.remaining < 0 && route === "depenses";
    row.innerHTML = `
      <div class="balance-objective-heading">
        <button class="balance-objective-link" type="button">${balanceIcon(icon)}${title}</button>
        <span class="${surplus ? "balance-warning" : ""}">${metric.percent == null || balanceState.masked ? "" : metric.percent + " %"}</span>
      </div>
      <div class="balance-objective-values"><strong class="balance-objective-amount">${euro(actual)}</strong>
      <p>${metric.percent == null ? "Objectif non défini" : caption + " · " + euro(target)}</p></div>`;
    const action = row.querySelector("button");
    action.setAttribute("aria-label", title + " · " + euro(actual));
    action.onclick = () => showSection(route);
    row.onclick = event => {
      if (event.target !== action && !action.contains(event.target)) action.click();
    };
    if (metric.percent != null && !balanceState.masked) {
      const remaining = metric.remaining;
      const note = route === "depenses" ? (surplus ? "Dépassement" : "Budget restant") + " · " + euro(Math.abs(remaining))
        : remaining <= 0 ? "Objectif atteint" : route === "revenus" ? "Reste à percevoir · " + euro(remaining) : "Reste à épargner · " + euro(remaining);
      row.insertAdjacentHTML("beforeend", `<div class="balance-objective-progress ${surplus ? "balance-over-budget" : ""}">
        <progress max="100" value="${metric.progress}" aria-label="Progression de l’objectif ${title}"></progress></div>
        ${note ? `<p class="${surplus ? "balance-warning" : ""}">${note}</p>` : ""}`);
    }
    if (route === "epargne") row.insertAdjacentHTML("beforeend", "<p>Épargne bancaire et espèces · Aujourd’hui</p>");
    list.append(row);
  }
}

function openBalanceObjectiveSettings(only) {
  showSection("settings");
  editBalanceObjectives(only);
}

function editBalanceObjectives(only) {
  const fields = only ? balanceObjectiveFields.filter(([key]) => key === only) : balanceObjectiveFields;
  financePlannerForm(only ? "Modifier l’objectif d’épargne" : "Modifier les objectifs", fields.map(([key, title, , caption]) =>
    `<label>${title} · ${caption}<input class="modal-input" name="${key}" type="number" min="0" step="0.01"
      placeholder="Non défini" value="${escapeFinance(financeStore.getItem(key) || "")}"></label>`).join(""),
  async data => {
    const patch = {};
    for (const [key] of fields) {
      const value = data.get(key) || "0";
      if (!finiteFinance(value) || Number(value) < 0) throw Error("Indiquez un montant positif ou laissez le champ vide.");
      patch[key] = String(budgetCents(value) / 100);
    }
    await financeStore.write(patch);
  });
}

const financeExpenseToken = value => String(value ?? "").trim().toLowerCase();
const financeLegacyCard = row => financeExpenseToken(row.type) === "cb" || financeExpenseToken(row.moyenPaiement) === "cb";

function balanceExpenseClass(row) {
  const classify = value => {
    const type = financeExpenseToken(value);
    if (["fixe", "recurrente", "credit"].includes(type)) return "fixe";
    if (["variable", "courante"].includes(type)) return "variable";
    return "unknown";
  };
  const type = classify(row.type);
  return type === "unknown" ? classify(row.nature) : type;
}

const financeExpenseExceptional = row => row.exceptionnelle ??
  [row.type, row.nature].some(value => financeExpenseToken(value) === "exceptionnelle");

function financeExpenseClassificationPatch(row, kind) {
  if (!["fixe", "variable"].includes(kind) || kind === balanceExpenseClass(row)) return {};
  return financeExpenseToken(row.type) === "cb" ? {nature:kind} : {type:kind};
}
