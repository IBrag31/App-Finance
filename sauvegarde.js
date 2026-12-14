"use strict";

const financeLimit = 12 * 1024 * 1024;
const backupFormat = "finance-plus";
const backupVersion = 2;
const backupAAD = new TextEncoder().encode("finance-plus:2");
const base64Finance = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
const decodeFinance = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

async function backupKey(password, salt) {
  const subtle = crypto.subtle;
  const secret = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000},
    secret, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
}

async function encryptFinance(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(password, salt);
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = await crypto.subtle.encrypt({name: "AES-GCM", iv, additionalData: backupAAD}, key, bytes);
  return JSON.stringify({format: backupFormat, version: backupVersion, salt: base64Finance(salt),
    iv: base64Finance(iv), ciphertext: base64Finance(new Uint8Array(encrypted))});
}

async function decryptFinance(envelope, password) {
  if (envelope.format !== backupFormat || envelope.version !== backupVersion) throw Error("Version de sauvegarde inconnue");
  if (typeof envelope.salt !== "string" || envelope.salt.length !== 24 ||
      typeof envelope.iv !== "string" || envelope.iv.length !== 16 ||
      typeof envelope.ciphertext !== "string" || envelope.ciphertext.length > financeLimit) throw Error("Enveloppe invalide");
  const salt = decodeFinance(envelope.salt);
  const iv = decodeFinance(envelope.iv);
  if (salt.length !== 16 || iv.length !== 12) throw Error("Enveloppe invalide");
  const key = await backupKey(password, salt);
  let plain;
  try {
    plain = await crypto.subtle.decrypt({name: "AES-GCM", iv, additionalData: backupAAD},
      key, decodeFinance(envelope.ciphertext));
  } catch {
    throw Error("Phrase secrète incorrecte ou sauvegarde altérée");
  }
  return validateFinance(JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(plain)));
}

function legacyFinance(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Ancienne sauvegarde invalide");
  const snapshot = {};
  for (const [key, field] of Object.entries(financeLists)) {
    if (Object.hasOwn(data, field)) snapshot[key] = JSON.stringify(data[field]);
  }
  for (const [key, value] of Object.entries({
    especes: data.especes, finance_theme: data.theme,
    objectifRevenus: data.objectifsBudget?.revenus,
    objectifDepenses: data.objectifsBudget?.depenses,
    objectifEpargne: data.objectifsBudget?.epargne
  })) {
    if (value != null) snapshot[key] = String(value);
  }
  if (!Object.keys(snapshot).length) throw Error("Aucune donnée Finance reconnue");
  return validateFinance(snapshot);
}

function canonicalFinance(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalFinance).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort()
    .map(key => JSON.stringify(key) + ":" + canonicalFinance(value[key])).join(",") + "}";
  return JSON.stringify(value);
}

function mergeFinance(current, incoming) {
  const values = {...current};
  let added = 0, conflicts = 0;
  for (const key of financeKeys) {
    if (incoming[key] == null) continue;
    if (!Object.hasOwn(financeLists, key)) {
      if (current[key] == null) values[key] = incoming[key];
      else if (current[key] !== incoming[key]) conflicts++;
      continue;
    }
    const rows = JSON.parse(current[key] || "[]");
    const counts = new Map();
    const ids = new Set(rows.filter(row => row?.id != null).map(row => String(row.id)));
    const signature = row => {
      if (typeof row === "string") return row;
      const {id, financeRestoreId, ...fields} = row;
      return canonicalFinance(fields);
    };
    const exact = new Map();
    const identity = row => row?.financeRestoreId ?? row?.id;
    const take = (map, token) => {
      const count = map.get(token) || 0;
      if (count) map.set(token, count - 1);
      return count > 0;
    };
    for (const row of rows) {
      const match = signature(row);
      const token = JSON.stringify([identity(row), match]);
      counts.set(match, (counts.get(match) || 0) + 1);
      exact.set(token, (exact.get(token) || 0) + 1);
    }
    for (const row of JSON.parse(incoming[key])) {
      const match = signature(row);
      const token = JSON.stringify([identity(row), match]);
      if (take(exact, token)) {
        take(counts, match);
        continue;
      }
      if ((typeof row === "string" || row.id == null || typeof row.id === "number") && take(counts, match)) continue;
      if (key==="finance_classement" && rows.length || key==="finance_groupes" &&
        rows.some(group=>group.members.some(id=>row.members.includes(id)))) { conflicts++; continue; }
      if (key === "revenusDetail" && row.lepAnnee) {
        const declared = rows.some(item => item.lepAnnee === row.lepAnnee && String(item.compteId) === String(row.compteId));
        if (declared) { conflicts++; continue; }
        const original = rows.find(item => item.id === row.id && !item.lepAnnee);
        const {lepAnnee, ...unmarked} = row;
        if (original && canonicalFinance(original) === canonicalFinance(unmarked)) {
          original.lepAnnee = lepAnnee;
          added++;
          continue;
        }
      }
      if (row?.id != null && ids.has(String(row.id))) {
        if (["finance_groupes","finance_classement","finance_comptes", "finance_echeances", "finance_virements", "finance_foyers", "finance_participations", "finance_rapprochements", "finance_migrations", "finance_category_icons"].includes(key)) {
          conflicts++;
          continue;
        }
        row.financeRestoreId = identity(row);
        row.id = financeId();
        conflicts++;
      }
      if (key === "finance_virements" && rows.some(existing =>
        (row.participationKey && row.participationKey === existing.participationKey) ||
        (row.debitId && (row.debitId === existing.debitId || row.debitId === existing.creditId)) ||
        (row.creditId && (row.creditId === existing.debitId || row.creditId === existing.creditId)))) {
        conflicts++;
        continue;
      }
      if (row?.id != null) ids.add(String(row.id));
      rows.push(row);
      added++;
    }
    values[key] = JSON.stringify(rows);
  }
  return {values: identifyFinance(values), added, conflicts};
}

function financePassword(title, action, confirmPassword = false) {
  openModal(title, `<form id="finance-password-form">
    <label>Phrase secrète <input class="modal-input" name="password" type="password" required autocomplete="${confirmPassword ? "new-password" : "current-password"}"></label>
    ${confirmPassword ? '<label>Confirmation <input class="modal-input" name="confirmation" type="password" required autocomplete="new-password"></label>' : ""}
    <button class="action-btn-liquid">Continuer</button><p role="status"></p></form>`);
  const form = document.getElementById("finance-password-form");
  form.onsubmit = async event => {
    event.preventDefault();
    const {password, confirmation} = form.elements;
    const button = form.querySelector("button");
    const status = form.querySelector("p");
    button.disabled = true;
    try {
      if (confirmPassword && (password.value.length < 12 || password.value !== confirmation.value)) {
        throw Error("Utilisez au moins 12 caractères et confirmez la même phrase.");
      }
      await action(password.value);
      closeModal();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function sauvegardeAuto(recovery = false) {
  financePassword("Sauvegarde chiffrée", async password => {
    if (!recovery) await financeStore.settled();
    const text = await encryptFinance(financeStore.snapshot(), password);
    if (text.length > financeLimit) throw Error("La sauvegarde dépasse la taille maximale de restauration");
    downloadFinance(text, "finance-v2-" + getDateAujourdhui() + ".json");
  }, true);
}

function financePickFile(accept, action) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > financeLimit) throw Error("Fichier trop volumineux");
      await action(await file.text());
    } catch (error) {
      showToast(error.message);
    }
  };
  input.click();
}

async function runFinanceRestore(snapshot, next) {
  migrationProgress("Restauration en cours", "Vérification des modifications.");
  setBalanceModalBusy(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  document.getElementById("migration-stage").textContent = "Écriture du point de retour et vérification IndexedDB.";
  await financeStore.restore(snapshot, next);
  document.getElementById("migration-stage").textContent = "Mise à jour des écrans.";
  try {
    loadThemeSettings();
    refreshApp();
    return true;
  } catch {
    return false;
  }
}

function previewFinanceRestore(incoming) {
  const snapshot = financeStore.snapshot();
  const result = mergeFinance(snapshot, normalizeFinanceLegacy(incoming));
  const count = "Éléments à ajouter : " + result.added + ". Conflits : " + result.conflicts + ".";
  openModal("Fusionner la sauvegarde chiffrée", `<p>${count}</p>
    <p>Les paramètres et soldes de référence locaux priment.</p>
    <button id="finance-apply-restore" class="modal-button">Confirmer la fusion</button>`);
  document.getElementById("finance-apply-restore").onclick = async event => {
    event.target.disabled = true;
    try {
      const refreshed = await runFinanceRestore(snapshot, result.values);
      openModal("Fusion terminée", `<p role="status">${count} ${refreshed ? "Écriture vérifiée." : "Écriture vérifiée. Rechargez Balance pour actualiser les écrans."}</p>`);
    } catch (error) {
      migrationFailure(error);
    } finally {
      setBalanceModalBusy(false);
    }
  };
}

function restaurerDepuisIcloud() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json,public.json";
  input.hidden = true;
  document.body.append(input);
  input.oncancel = () => input.remove();
  input.onchange = async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    migrationProgress("Lecture de la sauvegarde", "Lecture locale du fichier sélectionné.");
    setBalanceModalBusy(true);
    try {
      if (file.size > financeLimit) throw Error("Le fichier dépasse la limite de restauration.");
      const text = await file.text();
      let data;
      try { data = JSON.parse(text.replace(/^\uFEFF/, "")); }
      catch { throw Error("Le fichier n’est pas un JSON valide."); }
      if (data && Object.hasOwn(data, "format")) {
        financePassword("Ouvrir la sauvegarde", async password => {
          const incoming = await decryptFinance(data, password);
          setTimeout(() => previewFinanceRestore(incoming), 0);
        });
      } else {
        await openFinanceMigration(data);
      }
    } catch (error) {
      migrationFailure(error);
    } finally {
      setBalanceModalBusy(false);
    }
  };
  input.click();
}

async function restaurerPointFinance() {
  try {
    const checkpoint = await financeStore.checkpoint();
    if (!checkpoint) {
      openModal("Point local", '<p role="status">Aucun point de restauration disponible.</p>');
      return;
    }
    const snapshot = financeStore.snapshot();
    openModal("Revenir au point local", '<p>L’état actuel deviendra le nouveau point local.</p><button class="balance-button" id="finance-confirm-checkpoint">Revenir à cet état</button>');
    document.getElementById("finance-confirm-checkpoint").onclick = async event => {
      event.target.disabled = true;
      try {
        const refreshed = await runFinanceRestore(snapshot, checkpoint);
        openModal("Point local restauré", `<p role="status">${refreshed ? "Écriture vérifiée." : "Écriture vérifiée. Rechargez Balance pour actualiser les écrans."}</p>`);
      } catch (error) {
        migrationFailure(error);
      } finally {
        setBalanceModalBusy(false);
      }
    };
  } catch (error) {
    migrationFailure(error);
  }
}
