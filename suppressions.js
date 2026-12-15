"use strict";

const deletionRows = (snapshot,key) => JSON.parse(snapshot[key] || "[]");

function prepareBalanceDeletion(snapshot,key,id) {
  const next = {...snapshot};
  const rows = field => deletionRows(next,field);
  const save = (field,list) => { next[field] = JSON.stringify(list); };
  const idIs = value => value != null && id != null && sameFinanceId(value,id);
  const matches = rows(key).filter(row => idIs(row.id));
  if (matches.length !== 1) throw Error("Cette opération est introuvable ou son identifiant est ambigu. Rouvrez la liste.");
  const found = matches[0];
  const transfers = rows("finance_virements");
  const rules = rows("finance_echeances");
  const accounts = rows("finance_comptes");
  const transactions = ["depensesDetail","revenusDetail"];
  const ledger = transactions.flatMap(rows);
  const exclude = list => list.filter(row => !idIs(row.id));
  const assert = (condition,message) => { if (!condition) throw Error(message); };
  let impact = "";
  let complex = false;

  if (transactions.includes(key)) {
    const leg = key === "depensesDetail" ? "debitId" : "creditId";
    assert(!transfers.some(row => idIs(row[leg])), "Cette opération fait partie d’un virement interne. Consultez le virement pour préserver ses deux mouvements.");
    if (key === "depensesDetail") {
      const owned = rules.filter(row => idIs(row.referenceBudgetId));
      assert(!owned.some(row => budgetKind(row) === "credit"), "Cette dépense porte un financement. Gérez d’abord le contrat depuis Financements.");
      if (owned.length) {
        assert(!transfers.some(transfer => owned.some(rule => sameFinanceId(transfer.achatId,rule.id))),
          "Un virement finance cette programmation. Traitez-le avant de retirer la référence.");
        const ruleIds = new Set(owned.map(row => String(row.id)));
        save("finance_echeances",rules.filter(row => !ruleIds.has(String(row.id))));
        for (const field of transactions) save(field,rows(field).map(row =>
          owned.some(rule => hasScheduleFinance(row,rule)) ? {...row,rapprochement:""} : row));
        impact = "La référence et ses prochains prélèvements seront retirés. Les paiements enregistrés seront conservés et dissociés.";
        complex = true;
      }
    }
    if (found.rapprochement && !impact) impact = "L’association sera retirée. L’échéance pourra redevenir à vérifier. Les déclarations de reprise du financement sont conservées.";
    if (key === "revenusDetail" && found.lepAnnee != null && !impact) impact = "Le crédit d’intérêts sera retiré. Le taux du livret reste inchangé.";
    complex ||= Boolean(found.rapprochement);
    const atelierLink = key === "depensesDetail" ? "achatTransactionId" : "venteTransactionId";
    const devices = rows("atelier");
    if (devices.some(device => idIs(device[atelierLink]))) {
      save("atelier",devices.map(device => {
        if (!idIs(device[atelierLink])) return device;
        const updated = {...device};
        delete updated[atelierLink];
        return updated;
      }));
      impact += (impact ? " " : "") + "La fiche Atelier sera dissociée et ses montants seront conservés.";
      complex = true;
    }
  } else if (key === "finance_echeances") {
    complex = true;
    assert(!transfers.some(row => idIs(row.achatId)), "Cette règle possède un virement de financement lié. Traitez ce virement avant de retirer la règle.");
    for (const field of transactions) {
      const items = rows(field);
      if (items.some(row => hasScheduleFinance(row,found))) save(field,items.map(row =>
        hasScheduleFinance(row,found) ? {...row,rapprochement:""} : row));
    }
    if (budgetKind(found) === "credit") {
      const groups = rows("finance_groupes");
      if (groups.some(group => group.members.some(idIs))) save("finance_groupes",groups.map(group =>
        ({...group,members:group.members.filter(member => !idIs(member))})));
      // Conserver la référence liée pour consultation, sans la prolonger comme charge mensuelle.
      const expenses = rows("depensesDetail");
      if (found.referenceBudgetId && expenses.some(row => sameFinanceId(row.id,found.referenceBudgetId) && row.referenceBudget === true)) {
        save("depensesDetail",expenses.map(row => sameFinanceId(row.id,found.referenceBudgetId)
          ? {...row,referenceBudget:false} : row));
      }
    }
  } else if (key === "finance_virements") {
    assert(!found.debitId && !found.creditId, "Ce virement contient des lignes bancaires associées. La suppression est protégée pour préserver son historique.");
    assert(!found.participationKey, "Ce virement appartient à une participation. Gérez le versement dans le compte commun.");
    impact = "Les deux mouvements de ce virement seront retirés ensemble.";
    complex = true;
  } else if (key === "finance_participations") {
    assert(!transfers.some(row => hasScheduleFinance({rapprochement:row.participationKey},found)),
      "Des versements enregistrés utilisent cette participation. Modifiez la date de fin pour conserver l’historique.");
    impact = "Le calendrier de cette participation sera retiré. Les autres participations sont conservées.";
    complex = true;
  } else if (key === "finance_objectifs_epargne") {
    assert(!rules.some(row => idIs(row.objectifId)), "Cet objectif est utilisé par une programmation. Retirez d’abord son association.");
  } else if (key === "finance_cash_history") {
    const history = rows(key);
    let balance = history[0].solde - history[0].delta;
    const updated = [];
    let prior = balance;
    for (const row of history) {
      assert(row.solde - row.delta === prior,"L’historique d’espèces n’est pas continu. Corrigez le solde avant de supprimer une ligne.");
      prior = row.solde;
      if (idIs(row.id)) continue;
      const solde = row.type === "solde" ? row.solde : balance + row.delta;
      assert(Number.isSafeInteger(solde) && solde >= 0,"Cette suppression rendrait négatif un solde d’espèces.");
      updated.push({...row,solde,delta:solde - balance});
      balance = solde;
    }
    assert(prior === budgetCents(snapshot.especes || 0),"Le solde d’espèces diffère de l’historique. Aucune ligne n’a été modifiée.");
    next.especes = String(balance / 100);
    save(key,updated);
    return {next,impact:"Le solde et l’historique des espèces seront recalculés.",complex:true};
  } else if (key === "finance_comptes") {
    const used = ledger.some(row => idIs(row.compteId)) || rules.some(row => idIs(row.compteId) || Object.values(row.affectations || {}).some(idIs)) ||
      transfers.some(row => idIs(row.source) || idIs(row.destination)) ||
      rows("finance_participations").some(row => idIs(row.source) || idIs(row.destination) || idIs(row.compteId)) ||
      rows("finance_rapprochements").some(row => idIs(row.compteId)) || found.propriete === "joint" ||
      found.lep || accounts.some(row => idIs(row.lep?.compteId));
    assert(!used && Number(found.solde) === 0,
      "Ce compte a un solde, une configuration protégée ou des opérations associées. Réaffectez les opérations compatibles ou conservez le compte pour garder son historique.");
    complex = true;
  }

  const valueKey = key === "finance_virements" ? "virement:" + id : transactions.includes(key) ? "operation:" + id : "";
  if (valueKey && accounts.some(account => Object.hasOwn(account.lep?.valeurs || {},valueKey))) {
    save("finance_comptes",accounts.map(account => {
      if (!Object.hasOwn(account.lep?.valeurs || {},valueKey)) return account;
      const valeurs = {...account.lep.valeurs};
      delete valeurs[valueKey];
      return {...account,lep:{...account.lep,valeurs}};
    }));
    complex = true;
  }
  if (key === "finance_echeances" || key === "finance_groupes") {
    const preferences = rows("finance_classement");
    if (preferences.some(pref => pref.order?.some(idIs))) save("finance_classement",preferences.map(pref =>
      ({...pref,order:pref.order?.filter(member => !idIs(member))})));
  }
  save(key,exclude(rows(key)));
  return {next,impact,complex};
}

function confirmBalanceDeletion({key,id,name,label = "Supprimer",description = "",success,onCancel,onDone}) {
  const expected = financeStore.snapshot();
  let plan, blocked;
  try { plan = prepareBalanceDeletion(expected,key,id); }
  catch (error) { blocked = error.message; }
  openModal(label, '<p id="balance-delete-name"></p><p id="balance-delete-impact"></p>' +
    '<form id="balance-delete-form"><label id="balance-delete-extra" hidden><input type="checkbox" name="confirm"> Je confirme les conséquences décrites</label>' +
    '<div class="balance-action-grid"><button type="button" class="balance-button">Annuler</button><button type="submit" class="balance-button balance-delete-danger"></button></div>' +
    '<p role="alert"></p></form>');
  document.getElementById("balance-delete-name").textContent = name || "Opération sélectionnée";
  document.getElementById("balance-delete-impact").textContent = [description,plan?.impact].filter(Boolean).join(" ");
  const form = document.getElementById("balance-delete-form");
  const cancel = form.querySelector('button[type="button"]');
  const submit = form.querySelector('button[type="submit"]');
  const error = form.querySelector('[role="alert"]');
  const confirmation = form.elements.confirm;
  submit.textContent = label;
  submit.disabled = Boolean(blocked);
  error.textContent = blocked || "";
  confirmation.parentElement.hidden = !plan?.complex;
  confirmation.required = Boolean(plan?.complex);
  cancel.onclick = () => onCancel ? onCancel() : closeModal();
  cancel.focus();
  let busy = false;
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || blocked || plan.complex && !confirmation.checked) return;
    busy = true;
    cancel.disabled = submit.disabled = true;
    error.textContent = "";
    setBalanceModalBusy(true);
    let saved;
    try {
      saved = await financeStore.restore(expected,plan.next,{checkpoint:plan.complex ? "before-deletion" : null});
    } catch (failure) {
      error.textContent = "Suppression impossible. Aucune donnée n’a été modifiée. " + failure.message;
      return;
    } finally {
      busy = false;
      setBalanceModalBusy(false);
      cancel.disabled = submit.disabled = false;
    }
    closeModal();
    try { refreshApp(); onDone?.(); }
    catch (failure) { showToast("Suppression enregistrée. Rechargez Balance pour actualiser l’affichage."); return; }
    showBalanceDeletionUndo(success || "Suppression enregistrée.",saved,expected);
  };
}

function showBalanceDeletionUndo(message,saved,expected) {
  showToast(message,{label:"Annuler la suppression",run:async button => {
    button.disabled = true;
    try {
      await financeStore.restore(saved,expected,{checkpoint:null});
      refreshApp();
      showToast("Suppression annulée.");
    } catch {
      openModal("Annulation indisponible","<p>Les données ont changé depuis la suppression ou le stockage est indisponible. Aucune modification n’a été appliquée.</p>");
    }
  }});
}


function addBalanceDeletionAction(form,label,action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "balance-button";
  button.textContent = label;
  button.onclick = action;
  form.append(button);
}


async function openBalanceDeletionCheckpoint() {
  openModal("Annuler une suppression complexe",
    '<p id="balance-delete-checkpoint-info" role="status">Vérification du point local…</p>');
  const status = document.getElementById("balance-delete-checkpoint-info");
  try {
    const expected = financeStore.snapshot();
    const previous = await financeStore.deletionCheckpoint();
    if (!status.isConnected) return;
    if (!previous) {
      status.textContent = "Aucun point récent utilisable. L’annulation est protégée dès qu’une autre écriture a eu lieu.";
      return;
    }
    status.textContent = "Rétablir les données telles qu’elles étaient juste avant la dernière suppression complexe ?";
    const actions = document.createElement("div");
    status.after(actions);
    addBalanceDeletionAction(actions,"Rétablir les données",async () => {
      const button = actions.querySelector("button");
      button.disabled = true;
      setBalanceModalBusy(true);
      try {
        await financeStore.restore(expected,previous,{checkpoint:null});
        refreshApp();
        showToast("Suppression annulée.");
      } catch (error) {
        status.textContent = "Annulation impossible. " + error.message;
        return;
      } finally { setBalanceModalBusy(false); }
      closeModal();
    });
  } catch (error) {
    status.textContent = "Impossible de lire le point local. " + error.message;
  }
}
