"use strict";

function dateImportFinance(value) {
  value = value.trim().replace(/\s+/g, " ");
  const iso = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if (iso) {
    const [, date, hour, minute, second = "00"] = iso;
    return validDateFinance(date) && +hour <= 23 && +minute <= 59 && +second <= 59
      ? {date, heure: [hour, minute, second].join(":")} : null;
  }
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value);
  if (!match) return validDateFinance(value) ? {date: value, heure: ""} : null;
  const [, day, month, year, hour, minute, second = "00"] = match;
  const date = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
  if (!validDateFinance(date) || +hour > 23 || +minute > 59 || +second > 59) return null;
  return {date, heure: hour ? [hour, minute, second].join(":") : ""};
}

function amountImportFinance(value) {
  const clean = value.trim().replace(/\s*€$/, "").replace(/[\u00a0\u202f ]/g, "");
  if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(clean)) throw Error("Montant invalide");
  const amount = Number(clean.replace(",", "."));
  if (!finiteFinance(amount) || !amount) throw Error("Montant invalide");
  return amount;
}

function csvFinance(line) {
  // Vérifie que le parseur a consommé toute la ligne et respecte les séparateurs.
  const scanner = /(?:^|;)("(?:[^"]|"")*"|[^;"]*)(?=;|$)/gy;
  const values = [];
  let match;
  while ((match = scanner.exec(line))) {
    const raw = match[1];
    values.push((raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw).trim());
    if (scanner.lastIndex === line.length) return values;
  }
  throw Error("CSV invalide");
}

function parseImportFinance(source, provider) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
  const apple = provider === "apple";
  if (!apple && (lines.shift() || "").trim().toLowerCase() !== "date;libelle;montant") {
    throw Error("En-tête CSV attendu : date;libelle;montant");
  }
  if (!lines.length || lines.length > 20000) throw Error("Le fichier doit contenir 1 à 20 000 opérations");
  return lines.map((line, index) => {
    try {
      const fields = apple ? line.split("|").map(field => field.trim()) : csvFinance(line);
      if (fields.length !== (apple ? 5 : 3)) throw Error("Nombre de colonnes invalide");
      const date = dateImportFinance(fields[0]);
      const name = apple ? fields[2] || fields[1] : fields[1];
      const amount = amountImportFinance(fields[apple ? 3 : 2]);
      if (!date || !name || name.length > 240 || (apple && fields[4].length > 160)) throw Error("Date ou libellé invalide");
      return {...date, nom: name, montant: Math.abs(amount), credit: !apple && amount > 0,
        carte: apple ? fields[4] : ""};
    } catch (error) {
      throw Error("Ligne " + (index + (apple ? 1 : 2)) + " — " + error.message);
    }
  });
}

function importCandidatesFinance(rows, provider, compteId) {
  const counts = new Map();
  const keyOf = (row, isCredit) => {
    const date = dateImportFinance(String(row.date || ""));
    if (!date) return null;
    return JSON.stringify([isCredit, String(row.compteId || ""), date.date, row.heure || date.heure,
      Math.round(Number(row.montant) * 100), row.nom.trim().toLowerCase(), String(row.carte || "").trim()]);
  };
  for (const [credit, list] of [[false, window.depensesDetail], [true, window.revenusDetail]]) {
    for (const row of list) {
      const legacyApple = provider === "apple" && !row.sourceImport && row.type === "CB";
      if ((!legacyApple && row.sourceImport !== provider) || typeof row.nom !== "string") continue;
      const key = keyOf(row, credit);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return rows.filter(row => {
    const key = keyOf({...row, compteId}, row.credit);
    const count = counts.get(key) || 0;
    if (count) counts.set(key, count - 1);
    return count === 0;
  });
}

function importTransactionsCB() {
  openModal("Importer des opérations", `<form id="finance-import">
    <label>Source <select name="provider" class="modal-input"><option value="apple">Raccourcis Apple</option>
    <option value="fortuneo">Fortuneo · CSV normalisé</option><option value="credit-mutuel">Crédit Mutuel · CSV normalisé</option></select></label>
    <label>Compte <select name="account" class="modal-input">${accountOptionsFinance("")}</select></label>
    <label>Fichier <input name="file" class="modal-input" type="file" accept=".txt,.csv,text/plain,text/csv" required></label>
    <button class="action-btn-liquid">Vérifier</button><p role="status"></p></form>`);
  const form = document.getElementById("finance-import");
  form.onsubmit = async event => {
    event.preventDefault();
    const status = form.querySelector("p");
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const {provider, account, file} = form.elements;
      if (file.files[0].size > financeLimit) throw Error("Fichier trop volumineux");
      const source = provider.value, compteId = account.value;
      const rows = parseImportFinance(await file.files[0].text(), source);
      const candidates = importCandidatesFinance(rows, source, compteId);
      if (!candidates.length) {
        status.textContent = "Toutes les opérations figurent déjà dans cet import.";
        return;
      }
      openModal("Confirmer l’import", `<p>${candidates.length} opération(s) à ajouter, ${rows.length - candidates.length} déjà importée(s).</p>
        <button id="finance-apply-import" class="action-btn-liquid">Ajouter les opérations</button>`);
      document.getElementById("finance-apply-import").onclick = async click => {
        click.target.disabled = true;
        const fresh = importCandidatesFinance(rows, source, compteId);
        for (const {credit, ...fields} of fresh) {
          const transaction = {...fields, id: financeId(), compteId, sourceImport: source, mois: fields.date.slice(0, 7)};
          if (credit) window.revenusDetail.push({...transaction, moisBudget: transaction.mois});
          else window.depensesDetail.push({...transaction, type: "CB", categorie: detecterCategorie(fields.nom), commun: false});
        }
        try {
          await saveAll();
          refreshApp();
          closeModal();
          showToast(fresh.length + " opération(s) importée(s)");
        } catch (error) {
          showToast(error.message);
        }
      };
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}
