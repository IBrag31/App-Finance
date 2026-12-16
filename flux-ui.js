"use strict";

const financeFlowDate = () => getDateAujourdhui();

function financeFlowData() {
  return {schedules: financeSchedules(), credits: financeExternal(window.revenusDetail),
    expenses: financeExternal(window.depensesDetail), goals: window.objectifsEpargne, dateOf: financeDate,
    label: financeLabel, ledger: financeLedger(), jointIds: financeAccounts().filter(financeJoint).map(row => String(row.id)), contributions: (from, through) =>
      financeContributionLegs(financeContributions(), financeTransfers(), from, through)};
}

function financeLegCandidates(transfer, debit) {
  const account = debit ? transfer.source : transfer.destination;
  const date = debit ? transfer.debit : transfer.credit;
  const items = debit ? window.depensesDetail : window.revenusDetail;
  return items.filter(row => row.id != null && !row.rapprochement && !isFinanceInternal(row) &&
    sameFinanceId(row.compteId, account) && financeDate(row) === date &&
    budgetCents(row.montant) === budgetCents(transfer.montant));
}

function financeWriteTransfers(rows) {
  return financeStore.write({finance_virements: JSON.stringify(rows)});
}

function editFinanceTransfer(transfer, preset = {}) {
  if (financeAccounts().length < 2) {
    showToast("Ajoutez au moins deux comptes.");
    return;
  }
  const today = financeFlowDate();
  const linked = Boolean(transfer?.debitId || transfer?.creditId);
  financePlannerForm(transfer ? "Modifier le virement" : "Nouveau virement interne", `
    <label>Libellé ou motif <input class="modal-input" name="nom" maxlength="120" required value="${escapeFinance(transfer?.nom || preset.nom || "Virement interne")}"></label>
    <fieldset class="balance-flux-fieldset" ${linked ? "disabled" : ""}>
      <legend>Comptes et dates d’opération</legend>
      <label>Compte débité <select class="modal-input" name="source" required>${accountOptionsFinance(transfer?.source || preset.source || balanceState.account)}</select></label>
      <label>Compte crédité <select class="modal-input" name="destination" required>${accountOptionsFinance(transfer?.destination || preset.destination)}</select></label>
      <label>Montant (€) <input class="modal-input" name="montant" type="number" step="0.01" min="0.01" required value="${escapeFinance(transfer?.montant)}"></label>
      <label>Date du débit <input class="modal-input" name="debit" type="date" required value="${transfer?.debit || today}"></label>
      <label>Date du crédit <input class="modal-input" name="credit" type="date" required value="${transfer?.credit || today}"></label>
    </fieldset>
    <label><input name="debite" type="checkbox" ${transfer?.debite ? "checked" : ""} ${transfer?.debitId ? "disabled" : ""}> Débit constaté</label>
    <label><input name="credite" type="checkbox" ${transfer?.credite ? "checked" : ""} ${transfer?.creditId ? "disabled" : ""}> Crédit constaté</label>`,
  async data => {
    const current = financeTransfers();
    const previous = transfer && current.find(row => row.id === transfer.id);
    if (transfer && canonicalFinance(previous) !== canonicalFinance(transfer)) throw Error("Le virement a changé, ouvrez-le à nouveau.");
    const candidate = {...previous, id: previous?.id || financeId(), nom: data.get("nom").trim(),
      debite: Boolean(previous?.debitId) || data.has("debite"), credite: Boolean(previous?.creditId) || data.has("credite")};
    if (!linked) Object.assign(candidate, {source: data.get("source"), destination: data.get("destination"),
      montant: Number(data.get("montant")), debit: data.get("debit"), credit: data.get("credit")});
    validateFinanceTransfer(candidate);
    if (!candidate.nom || (candidate.debite && candidate.debit > today) || (candidate.credite && candidate.credit > today)) {
      throw Error("Un mouvement constaté doit être daté d’aujourd’hui ou d’une date passée.");
    }
    const ids = new Set(financeAccounts().map(account => String(account.id)));
    if (!ids.has(candidate.source) || !ids.has(candidate.destination)) throw Error("Sélectionnez deux comptes existants.");
    if (!previous && current.some(row => row.source === candidate.source && row.destination === candidate.destination &&
      row.debit === candidate.debit && row.credit === candidate.credit && budgetCents(row.montant) === budgetCents(candidate.montant)) &&
      !confirm("Un virement similaire existe. Enregistrer un deuxième virement distinct ?")) throw Error("Virement inchangé.");
    await financeWriteTransfers(previous ? current.map(row => row.id === candidate.id ? candidate : row) : [...current, candidate]);
  });
  if (transfer) addBalanceDeletionAction(document.getElementById("finance-planner-form"),"Supprimer le virement",() =>
    confirmBalanceDeletion({key:"finance_virements",id:transfer.id,name:transfer.nom,label:"Supprimer le virement",
      success:"Virement supprimé.",onCancel:() => editFinanceTransfer(transfer)}));
}

function linkFinanceTransfer(transfer, debit) {
  const candidates = financeLegCandidates(transfer, debit).filter(row => financeDate(row) <= financeFlowDate());
  openModal(debit ? "Associer le débit importé" : "Associer le crédit importé",
    '<p>Sélectionnez la ligne bancaire à reclasser comme mouvement interne.</p><ul class="finance-list" id="balance-transfer-matches"></ul>');
  const list = document.getElementById("balance-transfer-matches");
  if (!candidates.length) plannerRowFinance(list, "Aucune ligne compatible", "Vérifiez le compte, la date et le montant de la ligne importée.", []);
  for (const candidate of candidates) {
    plannerRowFinance(list, candidate.nom, balanceFormatDate(financeDate(candidate)) + " · " + euro(candidate.montant), [["Associer", async () => {
      const current = financeTransfers();
      const entry = current.find(row => row.id === transfer.id);
      if (!entry || !financeLegCandidates(entry, debit).some(row => row.id === candidate.id)) return;
      if (!debit && !entry.debite) {
        showToast("Confirmez ou associez d’abord le débit.");
        return;
      }
      const updated = {...entry, [debit ? "debitId" : "creditId"]: String(candidate.id), [debit ? "debite" : "credite"]: true};
      await financeWriteTransfers(current.map(row => row.id === entry.id ? updated : row));
      refreshApp();
      closeModal();
    }]]);
  }
}

function showFinanceAccountMovements(account) {
  const history = budgetActualRows(financeExternal(window.revenusDetail), financeExternal(window.depensesDetail), financeDate)
    .filter(row => sameFinanceId(row.account, account.id)).map(row => ({
      date: row.date, name: row.name, cents: row.income ? row.cents : -row.cents,
      actions: [["Modifier", () => row.income ? modifierRevenu(row.row) : showBalanceExpense(row.row)]]
    }));
  for (const entry of financeLedger()) {
    if (!sameFinanceId(entry.account, account.id)) continue;
    history.push({date: entry.date, cents: entry.cents, name: entry.name, state: entry.settled ? "Constaté" : "Prévu", actions: []});
  }
  openModal("Mouvements · " + account.nom, '<ul class="finance-list" id="balance-account-movements"></ul>');
  const list = document.getElementById("balance-account-movements");
  if (!history.length) plannerRowFinance(list, "Aucun mouvement daté", "", []);
  for (const row of history.sort((a, b) => b.date.localeCompare(a.date))) {
    plannerRowFinance(list, row.name, [row.date, balanceMoney(row.cents), row.state].filter(Boolean).join(" · "), row.actions);
  }
}

function openBalanceStatementPicker() {
  openModal("Contrôler un solde",'<ul class="finance-list" id="balance-statement-accounts"></ul>');
  const list = document.getElementById("balance-statement-accounts");
  const accounts = financeAccounts();
  if (!accounts.length) plannerRowFinance(list,"Aucun compte disponible","",[["Ajouter un compte",() => editFinanceAccount()]]);
  for (const account of accounts) plannerRowFinance(list,account.nom,"",[["Contrôler",() => showFinanceStatement(account)]]);
}

function showFinanceStatement(account) {
  openModal("Contrôler le solde · " + account.nom, `
    <form id="balance-statement-form">
      <label>Date de fin de journée <input class="modal-input" name="date" type="date" required max="${financeFlowDate()}" value="${financeFlowDate()}"></label>
      <label>Solde constaté (€) <input class="modal-input" name="solde" type="number" step="0.01" required></label>
      <button class="balance-button">Comparer</button>
    </form>
    <p id="balance-statement-result" role="status"></p>
    <div id="balance-statement-actions" class="balance-menu"></div>`);
  const form = document.getElementById("balance-statement-form");
  const result = document.getElementById("balance-statement-result");
  const actions = document.getElementById("balance-statement-actions");
  form.addEventListener("input", () => { actions.replaceChildren(); result.textContent = ""; });
  form.onsubmit = event => {
    event.preventDefault();
    actions.replaceChildren();
    try {
      const date = form.elements.date.value;
      const solde = form.elements.solde.value;
      if (!validDateFinance(date) || date > financeFlowDate() || !finiteFinance(solde)) throw Error("Date ou solde invalide.");
      const observed = budgetCents(solde);
      const comparison = financeBankReconciliation(account, date, observed, financeFlowData());
      const delta = observed - comparison.calcule;
      result.textContent = "Balance " + balanceMoney(comparison.calcule) + " · Banque " + balanceMoney(observed) +
        " · Écart " + balanceMoney(delta);
      const save = async adjust => {
        const updated = financeBankReconciliation(account, date, observed, financeFlowData());
        if (updated.calcule !== comparison.calcule) {
          actions.replaceChildren();
          throw Error("Le solde calculé a changé. Relancez la comparaison.");
        }
        if (adjust && !confirm("Ajouter un ajustement distinct à cette date, sans éditer les mouvements existants ?")) return;
        const statement = {...comparison, id: financeId(), ajuste: adjust};
        validateFinanceStatement(statement);
        await financeStore.write({finance_rapprochements: JSON.stringify([...financeStatements(), statement])});
        refreshApp();
        closeModal();
      };
      addFinanceAction(actions, "Enregistrer le contrôle", () => save(false), result);
      if (delta) {
        addFinanceAction(actions, "Vérifier les mouvements", () => showFinanceAccountMovements(account), result);
        if (date > account.date) addFinanceAction(actions, "Ajouter un ajustement explicite", () => save(true), result);
        else result.textContent += " · Vérifiez le solde de référence de cette date.";
      }
    } catch (error) {
      result.textContent = error.message;
    }
  };
}

function addFinanceAction(container, label, action, status) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.onclick = async () => {
    for (const control of container.querySelectorAll("button")) control.disabled = true;
    try {
      await action();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      for (const control of container.querySelectorAll("button")) control.disabled = false;
    }
  };
  container.append(button);
}

function showFinanceSalarySplit() {
  const accounts = financeAccounts();
  const defaultId = role => accounts.find(row => row.usage === role)?.id;
  openModal("Répartir le salaire", `
    <form id="balance-salary-form">
      <label>Compte du salaire <select class="modal-input" name="salary" required>${accountOptionsFinance(defaultId("salaire"))}</select></label>
      <label>Compte des dépenses variables <select class="modal-input" name="variable" required>${accountOptionsFinance(defaultId("variable"))}</select></label>
      <label>Compte d’épargne <select class="modal-input" name="savings" required>${accountOptionsFinance(defaultId("epargne"))}</select></label>
      <label>Budget variable souhaité (€) <input class="modal-input" name="variableTarget" type="number" min="0" step="0.01" required value="0"></label>
      <label>Versement d’épargne souhaité sur le cycle (€) <input class="modal-input" name="savingsTarget" type="number" min="0" step="0.01" required value="0"></label>
      <label>Réserve de sécurité sur le compte du salaire (€) <input class="modal-input" name="reserve" type="number" min="0" step="0.01" required value="0"></label>
      <p>Un budget variable à zéro couvre uniquement le besoin détecté par les prévisions.</p>
      <button class="balance-button">Calculer la répartition</button>
    </form>
    <p id="balance-salary-status" role="status"></p><ul class="finance-list" id="balance-salary-result"></ul>
    <div id="balance-salary-actions" class="balance-menu"></div>`);
  const form = document.getElementById("balance-salary-form");
  const status = document.getElementById("balance-salary-status");
  const details = document.getElementById("balance-salary-result");
  const actions = document.getElementById("balance-salary-actions");
  const reset = () => { details.replaceChildren(); actions.replaceChildren(); status.textContent = ""; };
  form.addEventListener("input", reset);
  const calculate = () => {
    const roles = Object.fromEntries(["salary", "variable", "savings"].map(role => [role,
      financeAccounts().find(account => sameFinanceId(account.id, form.elements[role].value))]));
    if (Object.values(roles).some(row => !row || financeJoint(row)) || new Set(Object.values(roles).map(row => row.id)).size !== 3 ||
      roles.savings.usage !== "epargne" || roles.salary.usage === "epargne" || roles.variable.usage === "epargne") {
      throw Error("Choisissez deux comptes courants distincts et un compte d’épargne.");
    }
    const amounts = Object.fromEntries(["variableTarget", "savingsTarget", "reserve"].map(field => {
      const value = form.elements[field].value;
      if (!finiteFinance(value) || Number(value) < 0) throw Error("Saisissez des montants positifs ou nuls.");
      return [field, budgetCents(value)];
    }));
    return financeSalarySplit({...roles, ...amounts, today: financeFlowDate(), data: financeFlowData(), transfers: financeTransfers()});
  };
  form.onsubmit = event => {
    event.preventDefault();
    reset();
    try {
      const result = calculate();
      status.textContent = "Cycle du " + result.cycle.start + " au " + result.cycle.end;
      for (const [label, cents] of [
        ["Salaire reçu", result.received], ["Charges personnelles restantes", result.charges], ["Participation au compte joint", result.participation], ["Solde disponible sur le compte variable", result.available],
        ["Dépenses variables prévues sur le compte", result.variableSpend], ["Besoin de financement variable", result.need], ["Versement d’épargne à prévoir", result.savingsAmount],
        ["Réserve de sécurité", result.reserve], ["Maximum transférable", result.max], ["Virement variable proposé", result.amount]
      ]) plannerRowFinance(details, label, balanceMoney(cents), []);
      for (const row of result.minimums) plannerRowFinance(details, "Minimum · " + row.account.nom,
        "Cycle depuis le " + row.from + " : " + balanceMoney(row.cycleCents) +
        " · Reste du cycle : " + balanceMoney(row.cents), []);
      if (!result.received) status.textContent += " · Associez ou saisissez le salaire effectivement reçu.";
      else if (!result.safe) status.textContent += " · Répartition bloquée : un minimum du cycle est insuffisant.";
      else if (result.amount < result.need) status.textContent += " · Le virement proposé couvre une partie du budget souhaité.";
      if (result.received && result.safe && result.proposed.length) {
        addFinanceAction(actions, "Enregistrer les virements prévus", async () => {
          const fresh = calculate();
          if (!fresh.safe || !fresh.received || canonicalFinance(fresh.proposed) !== canonicalFinance(result.proposed)) {
            actions.replaceChildren();
            throw Error("La prévision a changé. Relancez le calcul.");
          }
          await financeWriteTransfers([...financeTransfers(), ...fresh.proposed.map(row => ({...row, id: financeId()}))]);
          refreshApp();
          closeModal();
          showToast("Virements prévus enregistrés dans Balance");
        }, status);
      }
    } catch (error) {
      status.textContent = error.message;
    }
  };
}

function renderFinanceFlows(accounts) {
  const byId = id => accounts.find(account => sameFinanceId(account.id, id))?.nom || (String(id).startsWith("externe:") ? "Apport externe" : "Compte absent");
  const list = document.getElementById("balance-transfers");
  const controls = document.getElementById("balance-statements");
  list.replaceChildren();
  controls.replaceChildren();
  const transfers = financeTransfers();
  if (!transfers.length) plannerRowFinance(list, "Aucun virement interne", "", []);
  for (const transfer of [...transfers].sort((a, b) => b.debit.localeCompare(a.debit))) {
    const actions = transfer.participationKey ? [] : [["Modifier", () => editFinanceTransfer(transfer)]];
    if (!transfer.debitId && !transfer.source.startsWith("externe:")) actions.push(["Associer le débit", () => linkFinanceTransfer(transfer, true)]);
    if (!transfer.creditId && transfer.debite) actions.push(["Associer le crédit", () => linkFinanceTransfer(transfer, false)]);
    plannerRowFinance(list, transfer.nom, [
      byId(transfer.source) + " → " + byId(transfer.destination), euro(transfer.montant),
      (transfer.debite ? "Débité " : "Débit prévu ") + transfer.debit,
      (transfer.credite ? "Crédité " : "Crédit prévu ") + transfer.credit
    ].join(" · "), actions);
  }
  const statements = financeStatements();
  if (!statements.length) plannerRowFinance(controls, "Aucun solde bancaire contrôlé", "", []);
  for (const row of [...statements].reverse()) {
    plannerRowFinance(controls, byId(row.compteId) + " · " + balanceFormatDate(row.date),
      "Calculé " + balanceMoney(row.calcule) + " · Constaté " + balanceMoney(row.constate) +
      " · Écart " + balanceMoney(row.constate - row.calcule) + (row.ajuste ? " · Ajustement enregistré" : ""), []);
  }
}
