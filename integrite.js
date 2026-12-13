"use strict";

const integrityFamilies = {
  revenusDetail: "Revenus", depensesDetail: "Dépenses", epargneHistorique: "Épargne", especes: "Espèces",
  atelier: "Atelier", categoriesFinance: "Catégories personnalisées", finance_objectifs_epargne: "Objectifs d’épargne",
  objectifRevenus: "Objectif de revenus", objectifDepenses: "Plafond de dépenses", objectifEpargne: "Objectif d’épargne global"
};
const integrityRecoverable = new Set(["revenusDetail", "depensesDetail", "epargneHistorique"]);

async function readFinanceIntegrityBackup(raw, password) {
  if (raw?.format) return decryptFinance(raw, password);
  const prepared = await prepareFinanceMigration({}, raw);
  return Object.fromEntries(Object.keys(prepared.incoming).map(key => [
    key, Object.hasOwn(migrationLists, key)
      ? JSON.stringify(prepared.rows.filter(item => item.key === key).map(item => item.row))
      : prepared.incoming[key]
  ]));
}

function integrityIndex(rows, keyOf) {
  const index = new Map();
  for (const [position, row] of rows.entries()) {
    for (const key of keyOf(row)) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(position);
    }
  }
  return index;
}

function integrityIdentities(row) {
  return [...new Set([row?.id, row?.financeLegacyId, row?.financeRestoreId].filter(value => value != null).map(String))];
}

function integritySignature(key, row) {
  if (typeof row !== "object") return canonicalFinance(row);
  const {id, financeLegacyId, financeLegacyDate, financeRestoreId, ...fields} = row;
  if (migrationTransactionKeys.includes(key)) {
    const date = dateImportFinance(row.date || "");
    fields.date = date?.date || row.date || "";
    fields.heure = row.heure || date?.heure || "";
    fields.compteId ||= "";
    fields.montant = budgetCents(row.montant);
    fields.quotePart = budgetExpenseShare(row);
    fields.commun = Boolean(row.commun);
  }
  return canonicalFinance(fields);
}

function integritySimilarKey(key, row) {
  if (!integrityRecoverable.has(key)) return integritySignature(key, row);
  const day = dateImportFinance(row.date || "")?.date || "";
  const month = row.moisBudget || row.mois || day.slice(0,7);
  const name = financeLabel(row.nom || row.motif);
  return canonicalFinance([name, day || month, row.type || ""]);
}

function compareFinanceIntegrity(current, incoming) {
  const result = [];
  for (const [key,label] of Object.entries(integrityFamilies)) {
    if (!Object.hasOwn(incoming,key)) continue;
    if (!Object.hasOwn(financeLists,key)) {
      const match = budgetCents(current[key] || 0) === budgetCents(incoming[key]);
      result.push({key,label, source:incoming[key], local:current[key], status:match ? "retrouvée" : "modifiée"});
      continue;
    }
    const local = migrationRows(current,key), external = migrationRows(incoming,key), used = new Set();
    const identities = integrityIndex(local, integrityIdentities);
    const signatures = integrityIndex(local, row => [integritySignature(key,row)]);
    const similar = integrityIndex(local, row => [integritySimilarKey(key,row)]);
    const records = external.map((row,index) => ({key,label,source:row,index}));
    const matches = (map, values) => [...new Set(values.flatMap(value => map.get(value) || []))].filter(position => !used.has(position));
    const set = (item, position, status) => {
      used.add(position);
      Object.assign(item,{local:local[position],status});
    };
    for (const item of records) {
      const exact = matches(signatures,[integritySignature(key,item.source)]);
      const known = matches(identities,integrityIdentities(item.source)).find(position => exact.includes(position));
      if (known != null) set(item,known,"retrouvée");
    }
    for (const item of records.filter(row => !row.status)) {
      const known = matches(identities,integrityIdentities(item.source));
      const exact = matches(signatures,[integritySignature(key,item.source)]);
      const near = matches(similar,[integritySimilarKey(key,item.source)]);
      if (known.length === 1) set(item,known[0],"modifiée");
      else if (!known.length && exact.length) set(item,exact[0],"retrouvée");
      else item.status = known.length || near.length ? "ambiguë" : "potentiellement manquante";
    }
    result.push(...records, ...local.flatMap((row,index) => used.has(index) ? [] : [{key,label,local:row,status:"locale uniquement"}]));
  }
  return result;
}

function openFinanceIntegrity() {
  openModal("Vérifier mes données", `<p>Comparez un fichier Finance+ ou Balance à vos données locales. La comparaison est en lecture seule.</p>
    <label>Choisir une sauvegarde <input id="integrity-file" class="modal-input" type="file" accept=".json,application/json"></label>
    <p id="integrity-error" role="alert"></p>`);
  document.getElementById("integrity-file").onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > financeLimit) throw Error("Fichier trop volumineux.");
      const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      if (raw?.format) financePassword("Déchiffrer pour comparer", async password => {
        const incoming = await readFinanceIntegrityBackup(raw,password);
        setTimeout(() => showFinanceIntegrity(incoming),0);
      });
      else showFinanceIntegrity(await readFinanceIntegrityBackup(raw));
    } catch (error) {
      document.getElementById("integrity-error").textContent = error.message;
    }
  };
}

function integrityExpenseVisibility(row) {
  if (!row) return "";
  const period = financeExpensePeriod(row);
  if (!period) return "Sans mois · visible dans Tout l’historique";
  if (financeDate(row) > getDateAujourdhui()) return "Paiement prévu · hors du total réalisé";
  if (!row.compteId) return "Compte non renseigné · visible dans Budget personnel";
  return "";
}

function integrityLabel(item) {
  if (item.key !== "depensesDetail") return item.label;
  const type = (item.source || item.local)?.type;
  return ({fixe:"Dépenses fixes",variable:"Dépenses variables",CB:"Dépenses CB"})[type] || "Autres dépenses";
}

function showFinanceIntegrity(incoming) {
  const snapshot = financeStore.snapshot();
  const report = compareFinanceIntegrity(snapshot,incoming);
  openModal("Comparaison de la sauvegarde", `<p>Les opérations locales sans équivalent peuvent avoir été ajoutées après la sauvegarde.</p>
    <label>Comparer un mois <input id="integrity-month" class="modal-input" type="month"></label>
    <ul class="finance-list" id="integrity-summary"></ul><div id="integrity-review"></div>`);
  const summary = document.getElementById("integrity-summary"), review = document.getElementById("integrity-review");
  const render = () => {
    const month = document.getElementById("integrity-month").value;
    const scoped = report.filter(item => !month || !migrationTransactionKeys.includes(item.key) ||
      [item.source,item.local].some(row => row && (item.key === "depensesDetail" ? financeExpensePeriod(row) :
        row.moisBudget || row.mois || financeDate(row).slice(0,7)) === month));
    const families = new Map();
    for (const item of scoped) {
      const label = integrityLabel(item);
      if (!families.has(label)) families.set(label,new Map());
      const counters = families.get(label);
      counters.set(item.status,(counters.get(item.status) || 0)+1);
    }
    summary.replaceChildren();
    for (const [label,counters] of families) plannerRowFinance(summary,label,
      [...counters].map(([status,count]) => count + " · " + status).join(" / "),[]);
    review.replaceChildren();
    for (const item of scoped.filter(item => item.status !== "retrouvée" || item.key === "depensesDetail" && integrityExpenseVisibility(item.local))) {
      const row = item.source ?? item.local;
      const title = typeof row === "object" ? row.nom || row.appareil || row.motif || integrityLabel(item) : integrityLabel(item);
      const detail = [item.status, typeof row === "object" && (row.mois || row.date), typeof row === "object" && row.montant != null && euro(row.montant),
        item.key === "depensesDetail" && integrityExpenseVisibility(item.local)].filter(Boolean).join(" · ");
      const line = document.createElement("p");
      line.textContent = title + " · " + detail;
      review.append(line);
    }
    if (typeof renderFinanceIntegrityRecovery === "function") renderFinanceIntegrityRecovery(review, snapshot, incoming, scoped);
  };
  document.getElementById("integrity-month").onchange = render;
  render();
}

function integrityRecoveryCandidate(item, incoming) {
  if (!integrityRecoverable.has(item.key) || !["ambiguë","potentiellement manquante"].includes(item.status)) return false;
  const row = item.source;
  if (row.rapprochement || row.lepAnnee) return false;
  const id = String(row.id);
  return !migrationRows(incoming,"finance_virements").some(transfer => [transfer.debitId,transfer.creditId].some(value => value != null && String(value) === id));
}

function financeIntegrityRecovery(snapshot,incoming,selected) {
  const values = {...snapshot};
  const verified = compareFinanceIntegrity(snapshot,incoming);
  for (const key of integrityRecoverable) {
    const rows = migrationRows(snapshot,key);
    const identifiers = new Set(rows.flatMap(integrityIdentities));
    for (const item of verified.filter(row => row.key === key && selected.has(key + ":" + row.index))) {
      if (!integrityRecoveryCandidate(item,incoming)) throw Error("Une ligne sélectionnée n’est plus récupérable.");
      const row = {...item.source};
      if (integrityIdentities(row).some(id => identifiers.has(id))) throw Error("Une ligne possède déjà un identifiant correspondant.");
      row.id ??= financeId();
      // Une récupération historique ne doit pas ajouter un débit ou crédit à un compte actif.
      if (migrationTransactionKeys.includes(key)) row.compteId = "";
      rows.push(row);
      for (const id of integrityIdentities(row)) identifiers.add(id);
    }
    if (rows.length !== migrationRows(snapshot,key).length) values[key] = JSON.stringify(rows);
  }
  return validateFinance(values);
}

function renderFinanceIntegrityRecovery(node,snapshot,incoming,report) {
  const candidates = report.filter(item => integrityRecoveryCandidate(item,incoming));
  if (!candidates.length) return;
  const group = document.createElement("details");
  group.innerHTML = '<summary>Récupérer certaines opérations</summary><p>Cochez uniquement les opérations à rétablir. Les transactions récupérées restent sans compte bancaire. Les soldes actuels ne changent pas.</p>';
  const all = document.createElement("button");
  all.type = "button";
  all.className = "balance-button";
  all.textContent = "Sélectionner les lignes sans correspondance";
  group.append(all);
  const fields = candidates.map(item => {
    const label = document.createElement("label"), field = document.createElement("input");
    field.type = "checkbox";
    field.value = item.key + ":" + item.index;
    const source = item.source;
    label.append(field, " " + (source.nom || source.motif || integrityLabel(item)) + " · " +
      (source.mois || source.date || "Sans mois") + " · " + euro(source.montant) +
      (item.status === "ambiguë" ? " · Correspondance ambiguë, à vérifier" : ""));
    group.append(label);
    return {field,item};
  });
  all.onclick = () => fields.forEach(({field,item}) => { field.checked = item.status !== "ambiguë"; });
  const button = document.createElement("button"), status = document.createElement("p");
  button.type = "button";
  button.className = "balance-button";
  button.textContent = "Confirmer la récupération";
  status.setAttribute("role","status");
  group.append(button,status);
  node.prepend(group);
  button.onclick = async () => {
    const chosen = fields.filter(({field}) => field.checked);
    if (!chosen.length) { status.textContent = "Sélectionnez au moins une opération à récupérer."; return; }
    if (!confirm("Récupérer " + chosen.length + " opération(s) sélectionnée(s) ? Un point de retour sera créé.")) return;
    button.disabled = true;
    try {
      const next = financeIntegrityRecovery(snapshot,incoming,new Set(chosen.map(({field}) => field.value)));
      await financeStore.restore(snapshot,next);
      refreshApp();
      showFinanceIntegrity(incoming);
      showToast("Récupération enregistrée et vérifiée.");
    } catch (error) {
      status.textContent = error.message;
    } finally { button.disabled = false; }
  };
}
