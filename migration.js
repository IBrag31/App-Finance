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

const migrationLabels = {...migrationLists, categoriesFinance: "Catégories personnalisées",
  objectifRevenus: "Objectif de revenus", objectifDepenses: "Plafond de dépenses", objectifEpargne: "Objectif d’épargne global",
  especes: "Espèces", finance_theme: "Apparence"};

function migrationRows(snapshot, key) {
  return JSON.parse(snapshot[key] || "[]");
}

function migrationMatchKey(key, row, exact = false) {
  const date = dateImportFinance(String(row.date || ""));
  if (!migrationTransactionKeys.includes(key)) {
    const {id, financeLegacyId, financeRestoreId, achatTransactionId, venteTransactionId, ...fields} = row;
    return canonicalFinance(fields);
  }
  const common = [key, financeLabel(row.nom), budgetCents(row.montant), date?.date || row.mois || ""];
  if (!exact) return canonicalFinance(common);
  return canonicalFinance([...common, row.heure || date?.heure || "", financeLabel(row.carte || ""),
    String(row.compteId || ""), row.type || "", String(row.categorie || ""), row.mois || "",
    row.moisBudget || "", budgetExpenseShare(row), Boolean(row.commun)]);
}

async function migrationIdentifier(key, row, occurrence) {
  const bytes = new TextEncoder().encode(canonicalFinance([key, row, occurrence]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "finance-legacy-" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function prepareFinanceMigration(snapshot, raw) {
  const original = legacyFinance(raw);
  const incoming = normalizeFinanceLegacy(original, true);
  // Restreindre le JSON Finance+ aux familles historiques. Les sauvegardes Balance utilisent le flux chiffré.
  for (const key of Object.keys(incoming)) if (!Object.hasOwn(migrationLabels, key)) delete incoming[key];
  if (!Object.keys(incoming).length) throw Error("Ce fichier ne contient aucune donnée historique Finance+.");
  const prior = new Set(migrationRows(snapshot, "finance_migrations").map(row => row.id));
  const rows = [];
  for (const key of Object.keys(migrationLists)) {
    const current = migrationRows(snapshot, key);
    const byId = new Map(current.map(row => [String(row.id), row]));
    const signatures = new Set(current.map(row => migrationMatchKey(key, row)));
    const strictSignatures = new Set(current.map(row => migrationMatchKey(key, row, true)));
    const byLegacyId = new Map();
    for (const row of current) {
      const identifier = String(row.financeLegacyId ?? row.id);
      if (!byLegacyId.has(identifier)) byLegacyId.set(identifier, []);
      byLegacyId.get(identifier).push(row);
    }
    const seen = new Map(), matched = new Set();
    const originalRows = migrationRows(original, key);
    for (const [index, source] of migrationRows(incoming, key).entries()) {
      const row = {...source};
      if (typeof row.date === "string" && migrationTransactionKeys.includes(key)) {
        const date = dateImportFinance(row.date);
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
      const originalId = row.id;
      // L’empreinte reste compatible avec les précédentes restaurations.
      if (key === "depensesDetail") {
        const originalRow = originalRows[index];
        if (validDateFinance(String(originalRow.mois || "") + "-01")) row.mois = originalRow.mois;
        if (financeLegacyCard(originalRow) || balanceExpenseClass(originalRow) !== "unknown") row.type = originalRow.type;
        if (originalRow.categorie != null && originalRow.categorie !== "CB") row.categorie = originalRow.categorie;
        if (originalRow.categorie === "CB" && !financeLegacyCard(row)) row.moyenPaiement = "CB";
        if (!originalRow.compteId && !financeDate(row) && !financeExpensePeriod(row) &&
          !financeLegacyCard(row) && balanceExpenseClass(row) !== "unknown") row.referenceBudget = true;
      }
      const candidates = originalId == null ? [] : byLegacyId.get(String(originalId)) || [];
      const identical = candidate => migrationMatchKey(key, candidate, true) === migrationMatchKey(key, row, true);
      const sameOriginal = candidates.find(candidate => !matched.has(candidate) && (identical(candidate) ||
        (migrationTransactionKeys.includes(key) && !row.compteId && identical({...candidate, compteId: ""}))));
      const existing = byId.get(id) || sameOriginal;
      if (existing) matched.add(existing);
      const exactWithoutIdentity = !existing && strictSignatures.has(migrationMatchKey(key, row, true));
      const similar = !existing && migrationTransactionKeys.includes(key) && (signatures.has(migrationMatchKey(key, row)) || candidates.length);
      rows.push({key, id, row: {...row, id, ...(originalId == null ? {} : {financeLegacyId: originalId}),
        ...(source.date !== row.date ? {financeLegacyDate: source.date} : {})},
        existing, processed: prior.has(id) || Boolean(existing),
        status: existing || prior.has(id) ? "connue" : exactWithoutIdentity ? "identique" : similar ? "similaire" : "nouvelle"});
    }
  }
  return {snapshot, incoming, rows};
}

function financeMigrationPayload(prepared, mode, ignore = new Set()) {
  const {snapshot, incoming, rows} = prepared;
  if (!["complete", "fusion"].includes(mode)) throw Error("Mode de restauration invalide.");
  const complete = mode === "complete";
  const values = {...snapshot};
  const knownAccounts = new Set(migrationRows(snapshot, "finance_comptes").map(row => String(row.id)));
  const transfers = migrationRows(snapshot, "finance_virements");
  const atelier = migrationRows(snapshot, "atelier");
  const protectedIds = new Set([...transfers.flatMap(row => [row.debitId, row.creditId]),
    ...atelier.flatMap(row => [row.achatTransactionId, row.venteTransactionId]),
    ...migrationRows(snapshot,"finance_echeances").map(rule => rule.referenceBudgetId)].filter(Boolean).map(String));
  const log = new Map(migrationRows(snapshot, "finance_migrations").map(row => [row.id, row]));
  let retained = 0, added = 0, keptLocalScalars = 0, omitted = 0;
  for (const key of Object.keys(migrationLists)) {
    if (!Object.hasOwn(incoming, key)) continue;
    const current = migrationRows(snapshot, key);
    const items = rows.filter(item => item.key === key);
    if (complete) {
      const identifiers = new Set(current.map(row => String(row.id)));
      for (const [id, entry] of log) if (entry.key === key || identifiers.has(id)) log.delete(id);
    }
    const result = complete ? [] : current.slice();
    for (const item of items) {
      if (!complete && item.processed) continue;
      if (!complete && ["identique", "similaire"].includes(item.status) && ignore.has(item.id)) {
        log.set(item.id, {id: item.id, decision: "ignorer", key});
        omitted++;
        continue;
      }
      const row = {...item.row};
      if (migrationTransactionKeys.includes(key)) {
        const account = String(item.existing?.compteId || "");
        row.compteId = knownAccounts.has(account) ? account : "";
        // Les nouveaux fichiers Finance+ ne peuvent pas fabriquer un rapprochement Balance.
        delete row.rapprochement;
        if (row.compteId && item.existing?.rapprochement) row.rapprochement = item.existing.rapprochement;
        if (row.compteId && item.existing?.lepAnnee) row.lepAnnee = item.existing.lepAnnee;
      }
      if (key === "atelier") {
        delete row.achatTransactionId;
        delete row.venteTransactionId;
      }
      if (complete && item.existing) {
        row.id = item.existing.id;
        if (key === "atelier") for (const field of ["achatTransactionId", "venteTransactionId"]) {
          if (item.existing[field]) row[field] = item.existing[field];
        }
      }
      result.push(row);
      added++;
      log.set(item.id, {id: item.id, decision: "importer", key});
    }
    if (complete && migrationTransactionKeys.includes(key)) {
      const ids = new Set(result.map(row => String(row.id)));
      for (const row of current) {
        if (!ids.has(String(row.id)) && (protectedIds.has(String(row.id)) || row.rapprochement || row.lepAnnee)) {
          result.push(row);
          retained++;
        }
      }
    }
    values[key] = JSON.stringify(result);
  }
  for (const key of financeScalars) {
    if (!Object.hasOwn(incoming, key)) continue;
    if (complete || values[key] == null || (key !== "finance_theme" && Number(values[key]) === 0)) values[key] = incoming[key];
    else if (values[key] !== incoming[key]) keptLocalScalars++;
  }
  if (Object.hasOwn(incoming, "categoriesFinance")) values.categoriesFinance = complete ? incoming.categoriesFinance : JSON.stringify([
    ...new Set([...migrationRows(snapshot, "categoriesFinance"), ...migrationRows(incoming, "categoriesFinance")])
  ]);
  if (complete || log.size || Object.hasOwn(snapshot, "finance_migrations")) values.finance_migrations = JSON.stringify([...log.values()]);
  const checked = validateFinance(values);
  return {values: checked, retained, added, keptLocalScalars, omitted, warnings: checkFinanceMigrationReferences(checked)};
}

function checkFinanceMigrationReferences(snapshot) {
  const credits = migrationRows(snapshot, "revenusDetail");
  const expenses = migrationRows(snapshot, "depensesDetail");
  const accounts = new Set(migrationRows(snapshot, "finance_comptes").map(row => String(row.id)));
  const rules = new Map(migrationRows(snapshot, "finance_echeances").map(rule => [String(rule.id), rule]));
  const creditIds = new Set(credits.map(row => String(row.id))), debitIds = new Set(expenses.map(row => String(row.id)));
  let invalid = 0;
  for (const [rows, income] of [[credits, true], [expenses, false]]) {
    for (const row of rows) {
      if (row.compteId && !accounts.has(String(row.compteId))) invalid++;
      if (!row.rapprochement) continue;
      let key;
      try { key = JSON.parse(row.rapprochement); } catch { invalid++; continue; }
      const rule = Array.isArray(key) && rules.get(String(key[0]));
      if (!rule || !validDateFinance(key[1]) || budgetOccurrenceDate(rule, key[1].slice(0, 7)) !== key[1] ||
        String(rule.compteId) !== String(row.compteId) || budgetIncome(budgetKind(rule)) !== income) invalid++;
    }
  }
  for (const rule of rules.values()) if (!accounts.has(String(rule.compteId))) invalid++;
  for (const row of migrationRows(snapshot, "finance_virements")) {
    if (!accounts.has(String(row.source)) || !accounts.has(String(row.destination))) invalid++;
    if (row.debitId && !debitIds.has(String(row.debitId))) invalid++;
    if (row.creditId && !creditIds.has(String(row.creditId))) invalid++;
  }
  for (const row of migrationRows(snapshot, "atelier")) {
    if (row.achatTransactionId && !debitIds.has(String(row.achatTransactionId))) invalid++;
    if (row.venteTransactionId && !creditIds.has(String(row.venteTransactionId))) invalid++;
  }
  for (const row of migrationRows(snapshot, "finance_rapprochements")) if (!accounts.has(String(row.compteId))) invalid++;
  return invalid;
}

function migrationFamilyText(snapshot, key) {
  if (Object.hasOwn(financeLists, key)) return migrationRows(snapshot, key).length.toLocaleString("fr-FR");
  if (snapshot[key] == null) return "Absent";
  return key === "finance_theme" ? ({auto: "Automatique", dark: "Sombre", light: "Clair"}[snapshot[key]] || "Personnalisé")
    : euro(Number(snapshot[key]));
}

function migrationProgress(title, stage) {
  openModal(title, '<p id="migration-stage" role="status" aria-live="polite"></p><progress aria-label="Restauration en cours"></progress>');
  document.getElementById("migration-stage").textContent = stage;
}

function migrationFailure(error) {
  openModal("Restauration interrompue", '<p id="migration-error" role="alert"></p><button class="balance-button" onclick="closeModal()">Fermer</button>');
  document.getElementById("migration-error").textContent = error.message || "Impossible de lire ou d’enregistrer la sauvegarde.";
}

async function openFinanceMigration(raw) {
  migrationProgress("Préparation de la restauration", "Validation du fichier et lecture des familles.");
  setBalanceModalBusy(true);
  try {
    await financeStore.settled();
    const prepared = await prepareFinanceMigration(financeStore.snapshot(), raw);
    showFinanceMigrationPreview(prepared);
  } catch (error) {
    migrationFailure(error);
  } finally {
    setBalanceModalBusy(false);
  }
}

function showFinanceMigrationPreview(prepared) {
  const {snapshot, incoming, rows} = prepared;
  const ambiguous = rows.filter(row => ["identique", "similaire"].includes(row.status));
  openModal("Restaurer une sauvegarde Finance+", `
    <p>Le fichier reste sur cet appareil.</p>
    <form id="migration-form">
      <fieldset><legend>Mode de restauration</legend>
        <label><input type="radio" name="mode" value="complete" checked> Restauration complète</label>
        <p>Recommandée pour une première migration. Toutes les lignes du fichier sont conservées. Les familles indiquées sont remplacées.</p>
        <label><input type="radio" name="mode" value="fusion"> Fusion intelligente</label>
        <p>Ajoute les lignes nouvelles et conserve par défaut les opérations incertaines.</p>
      </fieldset>
      <p class="migration-caption">Actuel → Après restauration</p>
      <ul class="finance-list" id="migration-counts"></ul>
      <details id="migration-parameters-panel"><summary>Paramètres et catégories</summary><ul class="finance-list" id="migration-parameters"></ul></details>
      <p id="migration-notice" role="status"></p>
      <details id="migration-review" hidden><summary></summary>
        <p>Par défaut, toutes ces lignes seront ajoutées.</p>
        <button type="button" class="balance-button" id="migration-keep-all">Tout conserver</button>
        <button type="button" class="balance-button" id="migration-ignore-identical">Ignorer les lignes strictement identiques</button>
        <ul class="finance-list" id="migration-ambiguous"></ul>
      </details>
      <div class="migration-footer">
        <p>Un point de retour sera créé. Les comptes se configurent ensuite.</p>
        <button class="modal-button" id="migration-apply">Confirmer la restauration</button>
        <p id="migration-status" role="alert"></p>
      </div>
    </form>`);
  const form = document.getElementById("migration-form");
  const counts = document.getElementById("migration-counts");
  const parameters = document.getElementById("migration-parameters");
  const notice = document.getElementById("migration-notice");
  const review = document.getElementById("migration-review");
  const list = document.getElementById("migration-ambiguous");
  const button = document.getElementById("migration-apply");
  const status = document.getElementById("migration-status");
  review.querySelector("summary").textContent = ambiguous.length + " ligne(s) à vérifier, facultatif";
  for (const item of ambiguous) {
    plannerRowFinance(list, item.row.nom || migrationLists[item.key],
      [item.row.date || item.row.mois, euro(item.row.montant), item.status === "identique" ? "Identique sans preuve d’identité" : "Similaire"].filter(Boolean).join(" · "), []);
    const label = document.createElement("label");
    const control = document.createElement("input");
    control.type = "checkbox";
    control.value = item.id;
    control.dataset.status = item.status;
    label.append(control, " Ignorer cette ligne");
    list.lastElementChild.append(label);
  }
  for (const [id, predicate] of [["migration-keep-all", () => false], ["migration-ignore-identical", input => input.dataset.status === "identique"]]) {
    document.getElementById(id).onclick = () => {
      for (const input of list.querySelectorAll("input")) input.checked = predicate(input);
    };
  }
  function preview() {
    const mode = form.elements.mode.value;
    const result = financeMigrationPayload(prepared, mode);
    counts.replaceChildren();
    parameters.replaceChildren();
    for (const key of Object.keys(incoming)) {
      plannerRowFinance(Object.hasOwn(migrationLists, key) ? counts : parameters,
        migrationLabels[key], migrationFamilyText(snapshot, key) + " → " + migrationFamilyText(result.values, key), []);
    }
    parameters.parentElement.hidden = !parameters.children.length;
    review.hidden = mode === "complete" || !ambiguous.length;
    notice.textContent = [
      mode === "complete" && result.retained ? result.retained + " opération(s) liées seront conservées en plus du fichier." : "",
      mode === "fusion" ? rows.filter(row => row.processed).length + " ligne(s) déjà traitées." : "",
      result.keptLocalScalars ? result.keptLocalScalars + " paramètre(s) local(aux) non nul(s) conservé(s)." : "",
      result.warnings ? result.warnings + " référence(s) existante(s) à vérifier." : ""
    ].filter(Boolean).join(" ");
    button.textContent = mode === "complete" ? "Confirmer la restauration" : "Confirmer la fusion";
  }
  form.addEventListener("change", event => { if (event.target.name === "mode") preview(); });
  preview();
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    const mode = form.elements.mode.value;
    try {
      const result = financeMigrationPayload(prepared, mode,
        new Set([...list.querySelectorAll("input:checked")].map(input => input.value)));
      const refreshed = await runFinanceRestore(snapshot, result.values);
      showFinanceMigrationResult(prepared, result, mode, refreshed);
    } catch (error) {
      migrationFailure(error);
    } finally {
      setBalanceModalBusy(false);
    }
  };
}

function showFinanceMigrationResult(prepared, result, mode, refreshed) {
  openModal("Restauration terminée", '<p id="migration-outcome" role="status"></p><ul class="finance-list" id="migration-result"></ul>' +
    '<div class="balance-inline-actions"><button class="balance-button" onclick="openFinanceMigrationFollowup()">Affecter les comptes plus tard</button>' +
    '<button class="balance-button" onclick="restaurerPointFinance()">Revenir à l’état précédent</button></div>');
  const list = document.getElementById("migration-result");
  for (const key of Object.keys(prepared.incoming)) {
    plannerRowFinance(list, migrationLabels[key], migrationFamilyText(financeStore.snapshot(), key), []);
  }
  document.getElementById("migration-outcome").textContent = [
    result.added + (mode === "complete" ? " ligne(s) du fichier restaurées." : " ligne(s) ajoutées."),
    result.retained ? result.retained + " opération(s) liées conservées." : "",
    result.omitted ? result.omitted + " ligne(s) ignorées sur confirmation." : "",
    result.warnings ? result.warnings + " référence(s) à vérifier." : "",
    refreshed ? "Les données enregistrées ont été vérifiées." : "Écriture vérifiée. Rechargez Balance pour actualiser les écrans."
  ].filter(Boolean).join(" ");
}

function openFinanceMigrationFollowup() {
  const snapshot = financeStore.snapshot();
  const groups = new Map();
  for (const key of migrationTransactionKeys) {
    for (const row of migrationRows(snapshot, key)) {
      if (row.compteId || row.rapprochement || !financeDate(row)) continue;
      const group = migrationPayment(row);
      groups.set(group, (groups.get(group) || 0) + 1);
    }
  }
  openModal("Compléter la configuration", `
    <p>Aucune affectation n’est automatique. Les lignes sans date restent consultables dans l’historique.</p>
    <div class="balance-inline-actions">
      <button type="button" onclick="closeModal(); showSection('comptes')">Comptes et soldes de référence</button>
      <button type="button" onclick="closeModal(); showSection('intelligence')">Charges récurrentes et vérifications</button>
      <button type="button" onclick="closeModal(); showSection('depenses')">Vérifier les dépenses</button>
    </div>
    <details><summary>Repères de récurrence</summary><ul class="finance-list" id="migration-recurrences"></ul></details>
    <form id="migration-assignment"><div id="migration-mappings"></div>
      <button class="modal-button">Confirmer les affectations</button><p role="status"></p>
    </form>`);
  const references = document.getElementById("migration-recurrences");
  const expenses = financeExternal(window.depensesDetail);
  const known = expenses.filter(row => balanceExpenseClass(row) === "fixe" && !financeDate(row));
  for (const row of known) plannerRowFinance(references, row.nom,
    "Charge fixe historique · " + euro(row.montant), [["Préparer une échéance", () => editFinanceSchedule(null, {...row, posted: getDateAujourdhui()})]]);
  for (const row of recurringFinance(expenses)) {
    if (!known.some(item => item.nom === row.nom)) plannerRowFinance(references, row.nom,
      "Récurrence possible", [["Préparer une échéance", () => editFinanceSchedule(null, row)]]);
  }
  if (!references.children.length) plannerRowFinance(references, "Aucun repère détecté", "", []);
  const form = document.getElementById("migration-assignment");
  const mapping = document.getElementById("migration-mappings");
  const accounts = financeAccounts();
  const options = '<option value="">Laisser sans compte</option>' + accounts.map(row =>
    `<option value="${escapeFinance(row.id)}">${escapeFinance(row.nom)}</option>`).join("");
  for (const [group, count] of groups) {
    mapping.insertAdjacentHTML("beforeend", `<label>${group} · ${count} ligne(s)<select class="modal-input" name="${group}">${options}</select></label>`);
  }
  form.hidden = !groups.size || !accounts.length;
  form.onsubmit = async event => {
    event.preventDefault();
    try {
      const data = new FormData(form);
      const next = {...snapshot};
      let changed = 0;
      for (const key of migrationTransactionKeys) {
        if (!Object.hasOwn(snapshot, key)) continue;
        next[key] = JSON.stringify(migrationRows(snapshot, key).map(row => {
          const account = data.get(migrationPayment(row));
          if (!account || row.compteId || row.rapprochement || !financeDate(row)) return row;
          changed++;
          return {...row, compteId: account};
        }));
      }
      if (changed) await runFinanceRestore(snapshot, next);
      setBalanceModalBusy(false);
      closeModal();
      showToast(changed + " ligne(s) affectée(s)");
    } catch (error) {
      migrationFailure(error);
    } finally {
      setBalanceModalBusy(false);
    }
  };
}
