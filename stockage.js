"use strict";

const financeLists = {
  finance_groupes:"groupesFinancements",
  finance_classement:"classementFinancements",
  revenusDetail: "revenus",
  depensesDetail: "depenses",
  epargneHistorique: "epargne",
  atelier: "atelier",
  finance_objectifs_epargne: "objectifsEpargne",
  categoriesFinance: "categoriesPersonnalisees",
  finance_foyers: "foyers",
  finance_participations: "participations",
  finance_comptes: "comptes",
  finance_echeances: "echeances",
  finance_virements: "virements",
  finance_rapprochements: "rapprochements",
  finance_migrations: "migrations",
  finance_cash_history: "historiqueEspeces",
  finance_category_icons: "iconesCategories"
};
const financeScalars = ["especes", "objectifRevenus", "objectifDepenses", "objectifEpargne", "finance_theme"];
const financeKeys = [...Object.keys(financeLists), ...financeScalars];

function financeId() {
  return crypto.randomUUID();
}

function escapeFinance(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[char]);
}

function validateFinance(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Sauvegarde invalide");
  const clean = {};
  for (const key of financeKeys) {
    if (!Object.hasOwn(data, key)) continue;
    if (typeof data[key] !== "string") throw Error("Valeur invalide : " + key);
    if (Object.hasOwn(financeLists, key)) {
      const rows = JSON.parse(data[key]);
      if (!Array.isArray(rows) || rows.some(row => key === "categoriesFinance"
        ? typeof row !== "string"
        : !row || typeof row !== "object" || Array.isArray(row))) throw Error("Liste invalide : " + key);
      if (key==="finance_groupes") {
        const ids = new Set();
        for (const group of rows) {
          if (!group.nom || typeof group.id!=="string" || !["commun","personnel"].includes(group.space) ||
            !Array.isArray(group.members)) throw Error("Groupe invalide");
          for (const id of group.members) {
            if (typeof id!=="string" || ids.has(id)) throw Error("Association de financement invalide");
            ids.add(id);
          }
        }
      }
      if (key==="finance_classement" && (rows.length>1 || rows.some(row=>!Array.isArray(row.order) ||
        row.ignored!=null && !Array.isArray(row.ignored)))) throw Error("Classement invalide");
      for (const row of rows) {
        if (key === "categoriesFinance") continue;
        for (const field of ["nom", "mois", "date", "moisBudget", "categorie", "appareil", "type", "motif", "emoji", "carte", "compteId", "statut"]) {
          if (row[field] != null && typeof row[field] !== "string") throw Error("Champ invalide : " + field);
        }
        for (const field of ["montant", "cible", "achat", "pieces", "frais", "vente", "solde"]) {
          if (row[field] != null && !finiteFinance(row[field])) throw Error("Montant invalide : " + field);
        }
        if (row.id != null && typeof row.id !== "string" && !Number.isFinite(row.id)) throw Error("Identifiant invalide");
        if (["revenusDetail", "depensesDetail", "epargneHistorique", "finance_echeances"].includes(key)
          && !finiteFinance(row.montant)) throw Error("Montant manquant : " + key);
        if (key === "finance_comptes" && (typeof row.nom !== "string" || (row.solde == null ? row.propriete !== "joint" : !finiteFinance(row.solde))
          || !validDateFinance(row.date))) throw Error("Compte invalide");
        if (["finance_foyers", "finance_participations", "finance_comptes", "finance_virements"].includes(key)) {
          validateFinanceRevision(row);
        }
        if (key === "finance_foyers") validateFinanceHousehold(row);
        if (key === "finance_participations") validateFinanceContribution(row);
        if (key === "finance_comptes" && (row.propriete != null && !["joint", "personnel"].includes(row.propriete) ||
          row.propriete === "joint" && (typeof row.espaceId !== "string" ||
            [row.seuil, row.decouvert].some(value => value != null && (!finiteFinance(value) || Number(value) < 0))))) {
          throw Error("Configuration de compte joint invalide.");
        }
        if (key === "finance_echeances" && (!validDateFinance(row.date) || Number(row.montant) <= 0
          || typeof row.nom !== "string" || typeof row.compteId !== "string")) throw Error("Échéance invalide");
        if (key === "depensesDetail" && row.quotePart != null &&
          (typeof row.quotePart !== "number" || !Number.isFinite(row.quotePart) || row.quotePart < 0 || row.quotePart > 100)) {
          throw Error("Quote-part invalide");
        }
        if (["depensesDetail", "finance_echeances"].includes(key) && row.exceptionnelle != null &&
          typeof row.exceptionnelle !== "boolean") throw Error("Caractère exceptionnel invalide");
        if (key === "finance_echeances") validateBudgetSchedule(row);
        if (key === "finance_virements") validateFinanceTransfer(row);
        if (key === "finance_rapprochements") validateFinanceStatement(row);
        if (key === "finance_migrations" && (typeof row.id !== "string" || !["ignorer", "importer"].includes(row.decision))) throw Error("Décision de migration invalide");
        if (key === "finance_cash_history" && (!validDateFinance(row.date) || !Number.isSafeInteger(row.delta) || !Number.isSafeInteger(row.solde))) throw Error("Historique des espèces invalide");
        if (key === "finance_category_icons" && (typeof row.nom !== "string" || typeof row.icone !== "string")) throw Error("Icône de catégorie invalide");
        if (key === "finance_comptes" && row.lep != null) lepValidateSettings(row.lep);
        if (key === "revenusDetail" && row.lepAnnee != null && (!Number.isInteger(row.lepAnnee) ||
          row.lepAnnee < 1900 || row.lepAnnee > 9999)) throw Error("Année des intérêts invalide");
        if (key === "finance_comptes" && row.usage != null && !Object.hasOwn(financeAccountRoles, row.usage)) throw Error("Usage de compte invalide");
      }
    } else if (key === "finance_theme" ? !["auto", "light", "dark"].includes(data[key]) : !finiteFinance(data[key])) {
      throw Error("Paramètre invalide : " + key);
    }
    clean[key] = data[key];
  }
  return clean;
}

function finiteFinance(value) {
  return (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value)) && Math.abs(Number(value)) <= Number.MAX_SAFE_INTEGER / 100;
}

function validDateFinance(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

function identifyFinance(data) {
  const seen = new Set();
  for (const key of Object.keys(financeLists)) {
    if (!data[key] || ["categoriesFinance", "finance_migrations"].includes(key)) continue;
    const rows = JSON.parse(data[key]);
    for (const row of rows) {
      if (row.id == null || row.id === "" || seen.has(String(row.id))) {
        row.id = financeId();
      }
      seen.add(String(row.id));
    }
    data[key] = JSON.stringify(rows);
  }
  return data;
}

const financeStore = (() => {
  let db, revision, values = {}, pending = Promise.resolve(), failure, restoring = false;
  function change(update) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readwrite");
      const store = tx.objectStore("state");
      const request = store.get("current");
      let result, error;
      request.onsuccess = () => {
        try {
          result = update(request.result, store);
        } catch (cause) {
          error = cause;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(error || tx.error || Error("Écriture IndexedDB interrompue"));
    });
  }
  return {
    async open() {
      db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(financeBetaDatabase, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("state");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(Error("Fermez les autres fenêtres de Finance"));
      });
      const state = await change((current, store) => {
        if (current) return current;
        const legacy = {};
        for (const key of financeKeys) {
          const value = localStorage.getItem(financeBetaLocalPrefix + key);
          if (value !== null) legacy[key] = value;
        }
        const initial = financeDemoMode ? financeDemoData() : legacy;
        const migrated = {revision: 0, values: identifyFinance(normalizeFinanceLegacy(validateFinance(initial)))};
        store.put(migrated, "current");
        return migrated;
      });
      db.onversionchange = () => db.close();
      revision = state.revision;
      values = validateFinance(state.values);
    },
    async checkpoint() {
      await this.settled();
      return change((_, store) => new Promise(resolve => {
        const request = store.get("before-restore");
        request.onsuccess = () => resolve(request.result?.values);
        request.onerror = () => resolve(undefined);
      }));
    },
    async deletionCheckpoint() {
      await this.settled();
      return change((current,store) => new Promise(resolve => {
        const request = store.get("before-deletion");
        request.onsuccess = () => {
          const previous = request.result;
          resolve(previous && current.revision === previous.revision + 1 &&
            current.revision === revision ? previous.values : null);
        };
        request.onerror = () => resolve(null);
      }));
    },
    getItem(key) {
      return values[key] ?? null;
    },
    isOpen() {
      return revision !== undefined;
    },
    snapshot() {
      return {...values};
    },
    setItem(key, value) {
      this.write({[key]: String(value)});
    },
    restore(expected, next, {checkpoint = "before-restore"} = {}) {
      if (restoring) return Promise.reject(Error("Une restauration est déjà en cours."));
      const validated = validateFinance(next);
      restoring = true;
      const operation = pending.then(() => {
        if (failure) throw failure;
        if (canonicalFinance(expected) !== canonicalFinance(values)) throw Error("Les données ont changé. Rouvrez l’opération.");
        return change((current, store) => {
          if (current.revision !== revision || canonicalFinance(current.values) !== canonicalFinance(expected)) {
            throw Error("Les données ont changé dans une autre fenêtre. Rechargez Balance avant de réessayer.");
          }
          if (canonicalFinance(expected) === canonicalFinance(validated)) return {stored: current};
          const result = {};
          if (checkpoint) store.put(current, checkpoint);
          store.put({revision: revision + 1, values: validated}, "current");
          const verification = store.get("current");
          verification.onsuccess = () => {
            result.stored = verification.result;
            if (canonicalFinance(result.stored?.values) !== canonicalFinance(validated)) store.transaction.abort();
          };
          return result;
        }).then(({stored}) => {
          values = stored.values;
          revision = stored.revision;
          return {...values};
        });
      }).finally(() => { restoring = false; });
      pending = operation.catch(() => {});
      return operation;
    },
    write(patch, checkpoint = false, replace = false) {
      if (restoring) return Promise.reject(Error("Une restauration est déjà en cours."));
      values = replace ? {...patch} : {...values, ...patch};
      const next = values;
      const operation = pending.then(() => {
        if (failure) throw failure;
        return change((current, store) => {
          if (current.revision !== revision) throw Error("Données modifiées dans une autre fenêtre");
          if (checkpoint) store.put(current, "before-restore");
          store.put({revision: revision + 1, values: next}, "current");
        }).then(() => { revision++; });
      });
      pending = operation.catch(error => {
        if (!failure) {
          failure = error;
          showFinanceError(error);
        }
      });
      return operation;
    },
    async settled() {
      await pending;
      if (failure) throw failure;
    }
  };
})();

function showFinanceError(error) {
  const banner = document.getElementById("finance-storage-error");
  banner.hidden = false;
  banner.textContent = "Stockage indisponible. Rechargez Finance avant de continuer. " + error.message;
  document.getElementById("finance-shell").inert = true;
  document.getElementById("finance-storage-recovery").hidden = !financeStore.isOpen();
}

function downloadFinance(text, filename) {
  const url = URL.createObjectURL(new Blob([text], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
