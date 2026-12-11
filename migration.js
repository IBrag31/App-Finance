"use strict";

const migrationLists = {
  revenusDetail: "Revenus", depensesDetail: "Dépenses", epargneHistorique: "Épargne",
  atelier: "Atelier", finance_objectifs_epargne: "Objectifs d’épargne"
};
const migrationTransactionKeys = ["revenusDetail", "depensesDetail"];

function migrationPayment(row) {
  const name = financeLabel(row.carte || "");
  if (name.includes("swile")) return "Swile";
  if (name.includes("fortuneo")) return "Fortuneo";
  if (/visa\s*classic/.test(name)) return "Visa Classic";
  return "À régulariser";
}

function migrationMatchKey(key, row) {
  if (!migrationTransactionKeys.includes(key)) return "";
  const day = financeDate(row);
  return JSON.stringify([key, financeLabel(row.nom), budgetCents(row.montant),
    day || String(row.mois || ""), key === "depensesDetail" ? (row.type === "CB" ? "CB" : "") : ""]);
}

async function migrationIdentifier(key, row, occurrence) {
  const bytes = new TextEncoder().encode(canonicalFinance([key, row, occurrence]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "finance-legacy-" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function prepareFinanceMigration(snapshot, raw) {
  const incoming = normalizeFinanceLegacy(legacyFinance(raw));
  const prior = new Set(JSON.parse(snapshot.finance_migrations || "[]").map(row => row.id));
  const rows = [];
  for (const key of Object.keys(migrationLists)) {
    const current = JSON.parse(snapshot[key] || "[]");
    const candidates = new Set();
    for (const row of current) {
      prior.add(row.id);
      const signature = migrationMatchKey(key, row);
      candidates.add(signature);
    }
    const seen = new Map();
    const seenMatches = new Set();
    for (const source of JSON.parse(incoming[key] || "[]")) {
      const row = {...source};
      if (typeof row.date === "string" && migrationTransactionKeys.includes(key)) {
        const date = dateImportFinance(row.date.trim().replace(/\s+/g, " "));
        if (date) {
          row.date = date.date;
          if (date.heure) row.heure = date.heure;
          if (key === "depensesDetail" && row.type === "CB") row.mois = date.date.slice(0, 7);
        }
      }
      const signature = canonicalFinance(row);
      const occurrence = (seen.get(signature) || 0) + 1;
      seen.set(signature, occurrence);
      const id = await migrationIdentifier(key, row, occurrence);
      const match = migrationMatchKey(key, row);
      const originalId = row.id;
      const ambiguity = Boolean(match) && (candidates.has(match) || seenMatches.has(match));
      seenMatches.add(match);
      rows.push({key, id, row: {...row, id, ...(originalId == null ? {} : {financeLegacyId: originalId})},
        ambiguity, processed: prior.has(id), payment: migrationTransactionKeys.includes(key) ? migrationPayment(row) : null});
    }
  }
  return {snapshot, incoming, rows};
}

function financeMigrationPayload(prepared, decisions, accounts = []) {
  const {snapshot, incoming, rows} = prepared;
  const patch = {};
  const decisionsLog = JSON.parse(snapshot.finance_migrations || "[]");
  const kept = {};
  for (const item of rows) {
    if (item.processed) continue;
    const choice = decisions.get(item.id);
    if (item.ambiguity && !choice?.decision) throw Error("Confirmez chacun des doublons potentiels.");
    if (choice?.decision !== "ignorer") {
      const row = {...item.row};
      if (item.payment) row.compteId = choice?.account || "";
      (kept[item.key] ||= []).push(row);
    }
    decisionsLog.push({id: item.id, decision: choice?.decision === "ignorer" ? "ignorer" : "importer"});
  }
  for (const key of financeScalars) {
    if (incoming[key] != null && snapshot[key] == null) patch[key] = incoming[key];
  }
  for (const [key, items] of Object.entries(kept)) patch[key] = JSON.stringify([...JSON.parse(snapshot[key] || "[]"), ...items]);
  if (incoming.categoriesFinance != null) patch.categoriesFinance = JSON.stringify([...new Set([
    ...JSON.parse(snapshot.categoriesFinance || "[]"), ...JSON.parse(incoming.categoriesFinance)
  ])]);
  if (accounts.length) patch.finance_comptes = JSON.stringify([...JSON.parse(snapshot.finance_comptes || "[]"), ...accounts]);
  if (decisionsLog.length) patch.finance_migrations = JSON.stringify(decisionsLog);
  return validateFinance(patch);
}

async function openFinanceMigration(raw) {
  await financeStore.settled();
  const prepared = await prepareFinanceMigration(financeStore.snapshot(), raw);
  const knownAccounts = financeAccounts();
  const newAccounts = [];
  const pending = prepared.rows.filter(row => !row.processed);
  openModal("Importer une sauvegarde Finance+", `
    <p>Ancien format JSON. Le fichier est traité sur cet appareil.</p>
    <ul class="finance-list" id="migration-counts"></ul>
    <form id="migration-form">
      <fieldset><legend>Affecter les moyens de paiement</legend>
        <div id="migration-mappings"></div>
        <p>Swile reste sans compte bancaire sauf affectation explicite. Une opération sans date reste dans l’historique à régulariser.</p>
      </fieldset>
      <fieldset><legend>Ajouter un solde bancaire de référence</legend>
        <label>Compte <input class="modal-input" name="nom" maxlength="80"></label>
        <label>Solde de fin de journée (€) <input class="modal-input" name="solde" type="number" step="0.01"></label>
        <label>Date de référence <input class="modal-input" name="date" type="date"></label>
        <label>Usage <select class="modal-input" name="usage"><option value="courant">Courant</option><option value="salaire">Salaire et charges</option><option value="variable">Dépenses variables</option><option value="epargne">Épargne</option></select></label>
        <button class="balance-button" id="migration-add-account" type="button">Ajouter à l’aperçu</button>
        <ul class="finance-list" id="migration-accounts"></ul>
      </fieldset>
      <div id="migration-review"></div>
      <details><summary>Repères pour les charges récurrentes</summary><ul class="finance-list" id="migration-recurring"></ul><p>Vérifiez ces éléments dans le calendrier avant de créer des échéances.</p></details>
      <label><input name="confirm" type="checkbox" required> Confirmer la restauration et créer un point de retour</label>
      <button class="modal-button">Restaurer</button><p id="migration-status" role="status"></p>
    </form>`);
  const counts = document.getElementById("migration-counts");
  for (const [key, title] of Object.entries(migrationLists)) {
    plannerRowFinance(counts, title, prepared.rows.filter(row => row.key === key).length + " ligne(s)", []);
  }
  plannerRowFinance(counts, "Lignes déjà traitées", String(prepared.rows.length - pending.length), []);
  const form = document.getElementById("migration-form");
  const status = document.getElementById("migration-status");
  const mapping = document.getElementById("migration-mappings");
  const review = document.getElementById("migration-review");
  const incomingTransactions = pending.filter(item => item.payment);
  const reviews = pending.filter(item => item.ambiguity || item.payment);
  const option = (account, selected) => `<option value="${escapeFinance(account.id)}" ${String(account.id) === selected ? "selected" : ""}>${escapeFinance(account.nom)}</option>`;
  function options(selected = "") {
    return '<option value="">Sans compte</option>' + [...knownAccounts, ...newAccounts].map(account => option(account, selected)).join("");
  }
  for (const payment of new Set(incomingTransactions.map(item => item.payment))) {
    mapping.insertAdjacentHTML("beforeend", `<label>${payment} <select class="modal-input" data-migration-payment="${payment}">${options()}</select></label>`);
  }
  if (reviews.length) {
    const details = document.createElement("details");
    details.open = true;
    details.innerHTML = "<summary>Examiner les transactions et doublons potentiels</summary>";
    for (const [index, item] of reviews.entries()) {
      const info = item.row;
      details.insertAdjacentHTML("beforeend", `<fieldset>
        <legend>${escapeFinance(info.nom || migrationLists[item.key])} · ${escapeFinance(info.date || info.mois || "Sans date")} · ${euro(info.montant)}</legend>
        ${item.ambiguity ? `<label>Doublon potentiel <select class="modal-input" name="decision-${index}" required><option value="">Choisir</option><option value="garder">Conserver cette ligne</option><option value="ignorer">Ignorer cette ligne importée</option></select></label>` : ""}
        ${item.payment ? `<label>Compte · ${item.payment}<select class="modal-input" data-migration-row name="account-${index}"><option value="inherit">Suivre le moyen de paiement</option>${options()}</select></label>` : ""}
        </fieldset>`);
    }
    review.append(details);
  }
  const recurring = document.getElementById("migration-recurring");
  const references = incomingTransactions.filter(({key, row}) => key === "depensesDetail" && row.type === "fixe");
  for (const item of references) plannerRowFinance(recurring, item.row.nom, "Charge fixe historique · " + euro(item.row.montant), []);
  for (const item of recurringFinance(incomingTransactions.filter(row => row.key === "depensesDetail").map(item => item.row))) {
    if (!references.some(row => row.row.nom === item.nom)) plannerRowFinance(recurring, item.nom, "Récurrence possible sur trois mois", []);
  }
  if (!recurring.children.length) plannerRowFinance(recurring, "Aucun repère détecté", "", []);
  document.getElementById("migration-add-account").onclick = () => {
    try {
      const nom = form.elements.nom.value.trim(), solde = form.elements.solde.value, date = form.elements.date.value;
      if (!nom || !finiteFinance(solde) || !validDateFinance(date)) throw Error("Renseignez le nom, le solde et la date.");
      const row = {id: financeId(), nom, solde: Number(solde), date, usage: form.elements.usage.value};
      newAccounts.push(row);
      for (const select of form.querySelectorAll("[data-migration-row], [data-migration-payment]")) {
        select.insertAdjacentHTML("beforeend", option(row));
      }
      plannerRowFinance(document.getElementById("migration-accounts"), nom, date + " · " + euro(solde), []);
      for (const name of ["nom", "solde", "date"]) form.elements[name].value = "";
      status.textContent = "";
    } catch (error) { status.textContent = error.message; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button:not([type="button"])');
    button.disabled = true;
    try {
      if (canonicalFinance(prepared.snapshot) !== canonicalFinance(financeStore.snapshot())) throw Error("Les données ont changé. Rouvrez le fichier.");
      const payments = Object.fromEntries([...mapping.querySelectorAll("select")].map(select => [select.dataset.migrationPayment, select.value]));
      const decisions = new Map(reviews.map((item, index) => {
        const account = form.elements["account-" + index]?.value;
        return [item.id, {decision: form.elements["decision-" + index]?.value, account: account === "inherit" ? payments[item.payment] : account}];
      }));
      for (const item of incomingTransactions) {
        if (!decisions.has(item.id)) decisions.set(item.id, {account: payments[item.payment]});
      }
      const patch = financeMigrationPayload(prepared, decisions, newAccounts);
      if (Object.entries(patch).some(([key, value]) => prepared.snapshot[key] !== value)) await financeStore.write(patch, true);
      loadThemeSettings();
      loadBudgetSettings();
      refreshApp();
      closeModal();
      showToast("Sauvegarde historique traitée");
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}
