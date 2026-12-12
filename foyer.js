"use strict";

const financeJoint = account => account?.propriete === "joint";
const financePersonal = account => !financeJoint(account);
const financeHouseholds = () => JSON.parse(financeStore.getItem("finance_foyers") || "[]");
const financeContributions = () => JSON.parse(financeStore.getItem("finance_participations") || "[]");
const financeHousehold = account => financeHouseholds().find(row => row.id === account?.espaceId);

function validateFinanceHousehold(row) {
  if (typeof row.id !== "string" || typeof row.proprietaireId !== "string" || !Array.isArray(row.participants) ||
    !row.participants.length || row.participants.some(person => typeof person.id !== "string" ||
      typeof person.nom !== "string" || !person.nom.trim() || !Number.isInteger(person.part) || person.part < 0 ||
      person.part > 10000) || new Set(row.participants.map(person => person.id)).size !== row.participants.length ||
    row.participants.reduce((total, person) => total + person.part, 0) !== 10000 ||
    !row.participants.some(person => person.id === row.proprietaireId)) throw Error("Participants ou répartition invalides.");
}

function validateFinanceContribution(row) {
  if (typeof row.participantId !== "string" || typeof row.espaceId !== "string" || typeof row.destination !== "string" ||
    typeof row.source !== "string" || row.source === row.destination ||
    !validDateFinance(row.date) || !finiteFinance(row.montant) || Number(row.montant) <= 0 ||
    !["mensuelle", "ponctuelle"].includes(row.frequence)) throw Error("Participation invalide.");
  validateBudgetSchedule(row);
}

function validateFinanceRevision(row) {
  if (row.revision != null && (!Number.isSafeInteger(row.revision) || row.revision < 1) ||
    [row.auteurId, row.creeLe, row.modifieLe].some(value => value != null && typeof value !== "string")) {
    throw Error("Métadonnées de révision invalides.");
  }
}

function financeRecordRevision(previous, author, fields) {
  const now = new Date().toISOString();
  return {...previous, ...fields, creeLe: previous?.creeLe || now, modifieLe: now,
    revision: (previous?.revision || 0) + 1, ...(author ? {auteurId: author} : {})};
}

// Projection locale de l’apport réservé au foyer. L’origine bancaire reste dans le journal privé.
function financeHouseholdContribution(entry) {
  const {event, transfer} = entry;
  return {id: event.key, espaceId: transfer.espaceId, participantId: transfer.participantId,
    credit: transfer.credit, montant: transfer.montant, credite: transfer.credite,
    statut: event.excluded ? "Exclue" : transfer.credite ? "Réalisée" : transfer.debite ? "Débit constaté" :
      transfer.confirmee || event.status === "confirmé" ? "Confirmée" : "Prévue",
    creeLe: transfer.creeLe, modifieLe: transfer.modifieLe, revision: transfer.revision, auteurId: transfer.auteurId};
}

function financeContributionEntries(rules, transfers, from, through) {
  const claimed = new Set(transfers.map(row => row.participationKey).filter(Boolean));
  return budgetOccurrences(rules, from, through, [], () => "").filter(event => !event.excluded).map(event => {
    const rule = event.schedule;
    const saved = transfers.find(row => row.participationKey === event.key);
    const credit = event.date;
    return {event, saved, transfer: saved || {id: event.key, participationKey: event.key,
      participantId: rule.participantId, espaceId: rule.espaceId,
      source: rule.source || "externe:" + rule.participantId, destination: rule.destination,
      debit: credit, credit, nom: rule.nom, montant: event.cents / 100, debite: false, credite: false},
      generate: !claimed.has(event.key)};
  });
}

function financeContributionLegs(rules, transfers, from, through) {
  return financeContributionEntries(rules, transfers, from, through).filter(entry => entry.generate)
    .flatMap(entry => financeTransferLegs([entry.transfer]).filter(leg => !leg.account.startsWith("externe:"))
      .map(leg => ({...leg, participation: true})));
}

function financeReassignSchedules(schedules, ids, account, from, today, confirmed) {
  if (!financeJoint(account) || !validDateFinance(from) || from <= today && !confirmed) {
    throw Error("Confirmez explicitement une date passée ou choisissez une date future.");
  }
  if (!ids.length) throw Error("Sélectionnez au moins une échéance.");
  return schedules.map(rule => ids.includes(String(rule.id)) && !budgetIncome(budgetKind(rule))
    ? {...rule, affectations: {...rule.affectations, [from]: String(account.id)}} : rule);
}

function editFinanceReassignment(account) {
  const rules = financeSchedules().filter(rule => !budgetIncome(budgetKind(rule)));
  financePlannerForm("Réaffecter des échéances", `
    <p>Les opérations réelles déjà rapprochées restent sur le compte réellement débité.</p>
    <label>Date d’application <input name="date" type="date" class="modal-input" required value="${budgetDateOffset(getDateAujourdhui(), 1)}"></label>
    ${rules.map(rule => `<label><input type="checkbox" name="rule" value="${escapeFinance(rule.id)}"> ${escapeFinance(rule.nom)}</label>`).join("")}
    <label><input name="historique" type="checkbox"> Confirmer expressément la correction d’occurrences passées sans débit rapproché</label>`,
  async data => {
    const current = financeAccounts().find(row => sameFinanceId(row.id, account.id));
    const updated = financeReassignSchedules(financeSchedules(), data.getAll("rule"), current, data.get("date"),
      getDateAujourdhui(), data.has("historique"));
    await financeStore.write({finance_echeances: JSON.stringify(updated)});
  });
}

function editFinanceContribution(account, rule, once = false) {
  const group = financeHousehold(account);
  if (!group) return;
  const today = getDateAujourdhui();
  const accounts = financeAccounts().filter(financePersonal);
  financePlannerForm(rule ? "Modifier la participation" : "Enregistrer une participation", `
    <label>Participant <select name="person" class="modal-input">${group.participants.map(person =>
      `<option value="${escapeFinance(person.id)}" ${person.id === rule?.participantId ? "selected" : ""}>${escapeFinance(person.nom)}</option>`).join("")}</select></label>
    <label>Compte d’origine <select name="source" class="modal-input"><option value="">Apport externe</option>${accounts.map(row =>
      `<option value="${escapeFinance(row.id)}" ${sameFinanceId(row.id, rule?.source) ? "selected" : ""}>${escapeFinance(row.nom)}</option>`).join("")}</select></label>
    <label>Montant (€) <input name="montant" class="modal-input" type="number" min=".01" step=".01" required value="${rule?.montant ?? ""}"></label>
    <label>Fréquence <select name="frequence" class="modal-input"><option value="mensuelle">Mensuelle</option>
      <option value="ponctuelle" ${once || rule?.frequence === "ponctuelle" ? "selected" : ""}>Ponctuelle</option></select></label>
    <label>Date de début <input name="date" class="modal-input" type="date" value="${rule?.date || today}" required></label>
    <label>Jour du mois <input name="jour" class="modal-input" type="number" min="1" max="31" value="${rule?.jour || ""}"></label>
    <label>Date de fin <input name="fin" class="modal-input" type="date" value="${escapeFinance(rule?.fin)}"></label>`,
  async data => {
    const participant = group.participants.find(person => person.id === data.get("person"));
    const source = data.get("source");
    if (!participant || source && !accounts.some(row => sameFinanceId(row.id, source))) throw Error("Participation invalide.");
    const saved = financeTransfers().filter(row => row.participationKey && hasScheduleFinance({rapprochement: row.participationKey}, rule || {}));
    const updated = financeRecordRevision(rule, group.proprietaireId, {
      id: rule?.id || financeId(), nom: "Participation · " + participant.nom, participantId: participant.id,
      espaceId: group.id, destination: String(account.id), source, montant: Number(data.get("montant")),
      date: data.get("date"), fin: data.get("fin"), jour: Number(data.get("jour")) || null, frequence: data.get("frequence")
    });
    if (saved.length && ["date", "jour", "frequence", "source", "participantId"].some(
      field => (updated[field] ?? null) !== (rule[field] ?? null))) throw Error("Une occurrence est déjà enregistrée. Terminez cette règle et créez la suivante.");
    validateFinanceContribution(updated);
    await financeStore.write({finance_participations: JSON.stringify(
      [...financeContributions().filter(item => item.id !== updated.id), updated])});
  });
}

function editFinanceContributionOccurrence(account, {event, transfer}) {
  const rule = event.schedule;
  const today = getDateAujourdhui();
  const group = financeHousehold(account);
  const external = !rule.source;
  const reconciled = transfer.debitId || transfer.creditId;
  financePlannerForm("Participation · " + balanceFormatDate(event.date), `
    <label>Montant (€) <input type="number" name="montant" min=".01" step=".01" class="modal-input" value="${transfer.montant}" required ${reconciled ? "readonly" : ""}></label>
    <label>Date du débit ${external ? "externe" : ""} <input type="date" name="debit" class="modal-input" value="${transfer.debit}" required ${reconciled ? "readonly" : ""}></label>
    <label>Date du crédit <input type="date" name="credit" class="modal-input" value="${transfer.credit}" required ${reconciled ? "readonly" : ""}></label>
    <label>Statut <select class="modal-input" name="status" ${reconciled ? "disabled" : ""}>
      ${Object.entries({prevu:"Prévue", confirme:"Confirmée", debite:"Débit constaté, crédit attendu", realise:"Réalisée", exclu:"Exclue"}).map(([id, label]) =>
        `<option value="${id}" ${(transfer.credite ? "realise" : transfer.debite ? "debite" : event.excluded ? "exclu" : transfer.confirmee || event.status === "confirmé" ? "confirme" : "prevu") === id ? "selected" : ""}>${label}</option>`).join("")}
    </select></label>`, async data => {
    if (reconciled) throw Error("Annulez d’abord le rapprochement dans les virements.");
    const current = financeContributions().find(row => row.id === rule.id);
    if (!current || current.revision !== rule.revision) throw Error("La participation a changé. Ouvrez-la à nouveau.");
    const rows = financeTransfers();
    const previous = rows.find(row => row.participationKey === event.key);
    if (previous?.debitId || previous?.creditId) throw Error("La participation a été rapprochée.");
    const status = data.get("status"), debit = data.get("debit"), credit = data.get("credit");
    const updated = financeRecordRevision(previous, group.proprietaireId, {...transfer, id: previous?.id || financeId(),
      montant: Number(data.get("montant")), debit, credit, confirmee: status === "confirme",
      debite: status === "realise" || status === "debite", credite: status === "realise"});
    validateFinanceTransfer(updated);
    if (updated.debite && debit > today || updated.credite && credit > today) throw Error("Une opération constatée doit être datée au plus tard aujourd’hui.");
    if (status === "exclu" && previous?.debite) throw Error("Une participation débitée ne peut pas être exclue.");
    const exceptions = {...current.exceptions, [event.original]: {date: credit, montant: updated.montant,
      confirmee: status === "confirme", exclue: status === "exclu"}};
    const revised = financeRecordRevision(current, group.proprietaireId, {exceptions});
    validateFinanceContribution(revised);
    const transfers = rows.filter(row => row.participationKey !== event.key);
    if (status !== "exclu") transfers.push(updated);
    await financeStore.write({finance_participations: JSON.stringify(financeContributions().map(row => row.id === current.id ? revised : row)),
      finance_virements: JSON.stringify(transfers)});
  });
}

function financeJointAlerts(accounts, today, to) {
  const alerts = [];
  for (const account of accounts.filter(financeJoint)) {
    if (account.solde == null || account.date > today) alerts.push({name: account.nom, message: "Solde de référence à renseigner."});
    else if (account.date < budgetDateOffset(today, -90) && !financeStatements().some(row =>
      sameFinanceId(row.compteId, account.id) && row.date >= budgetDateOffset(today, -90))) {
      alerts.push({name: account.nom, message: "Solde de référence à actualiser."});
    }
    const rules = financeContributions().filter(row => sameFinanceId(row.destination, account.id));
    const monthStart = today.slice(0, 7) + "-01";
    const entries = financeContributionEntries(rules, financeTransfers(), monthStart, to);
    for (const {event, transfer} of entries) if (!event.excluded && transfer.credit < today && !transfer.credite && transfer.credit > account.date) {
      alerts.push({name: account.nom, message: "Participation non enregistrée · " + event.schedule.nom});
    }
    const charges = balanceCalendarEvents(today, to, id => sameFinanceId(id, account.id)).filter(row => row.due)
      .reduce((sum, row) => sum + row.cents, 0);
    const funding = entries.filter(row => !row.event.excluded && !row.transfer.credite)
      .reduce((sum, row) => sum + budgetCents(row.transfer.montant), 0);
    if (charges > funding) alerts.push({name: account.nom, message: "Charges restantes supérieures aux participations encore attendues."});
  }
  for (const rule of financeSchedules().filter(row => row.commun && !row.compteId)) {
    alerts.push({name: rule.nom, message: "Échéance commune sans compte de prélèvement identifié."});
  }
  return alerts;
}

function showFinanceJoint(account) {
  const today = getDateAujourdhui(), month = today.slice(0, 7), {end} = monthControlsFinance(month);
  const rules = financeContributions().filter(row => sameFinanceId(row.destination, account.id));
  const pending = balanceCalendarEvents(today, end, id => sameFinanceId(id, account.id)).filter(row => row.due);
  const charges = pending.reduce((total, row) => total + row.cents, 0);
  const forecast = financeProjection(account, end, financeSchedules(), window.revenusDetail, window.depensesDetail, today);
  const minimum = forecast?.minimum;
  const last = financeStatements().filter(row => sameFinanceId(row.compteId, account.id)).sort((a,b) => b.date.localeCompare(a.date))[0];
  const group = financeHousehold(account);
  const money = value => value == null ? "Indisponible" : balanceMoney(value);
  openModal(account.nom, `<div class="balance-joint-dashboard">
    <section class="finance-panel"><h2>${balanceIcon("people")}Compte joint</h2>
      <p>${escapeFinance(account.banque || "")}</p>
      <dl class="balance-savings-breakdown">
        <div><dt>Solde réel</dt><dd>${money(forecast?.real)}</dd></div><div><dt>Charges restantes</dt><dd>${money(charges)}</dd></div>
        <div><dt>Fin du mois</dt><dd>${money(forecast?.forecast)}</dd></div><div><dt>Solde minimum</dt><dd>${money(minimum)}</dd></div>
      </dl>
      <p>Dernier contrôle · ${last ? balanceFormatDate(last.date) : "Aucun"}</p>
      ${forecast?.overdraft ? `<p class="balance-warning">Risque de découvert le ${balanceFormatDate(forecast.overdraft)}</p>`
        : minimum != null && account.seuil > 0 && minimum < budgetCents(account.seuil) ? '<p class="balance-warning">Seuil d’alerte atteint pendant la période.</p>' : ""}
      <ul class="finance-list" id="joint-main-actions"></ul></section>
    <section class="finance-panel"><h2>${balanceIcon("in")}Participations mensuelles</h2><ul class="finance-list" id="joint-contributions"></ul></section>
    <section class="finance-panel"><h2>${balanceIcon("cycle")}Charges du foyer</h2><p>Total restant · ${money(charges)}</p><ul class="finance-list" id="joint-charges"></ul></section></div>`);
  const actions = document.getElementById("joint-main-actions");
  plannerRowFinance(actions, "Actions", "", [["Ajouter une dépense", () => openAddDepense(account.id)],
    ["Enregistrer une participation", () => editFinanceContribution(account, null, true)],
    ["Contrôler le solde", () => account.solde == null ? editFinanceAccount(account) : showFinanceStatement(account)],
    ["Consulter les mouvements", () => showFinanceAccountMovements(account)], ["Configurer", () => editFinanceAccount(account)],
    ["Réaffecter des échéances", () => editFinanceReassignment(account)],
    ["Calendrier commun", () => { closeModal(); selectBalanceAccount(String(account.id)); showSection("calendrier"); }]]);
  const contributions = document.getElementById("joint-contributions");
  const entries = financeContributionEntries(rules, financeTransfers(), month + "-01", end);
  for (const entry of entries) {
    const {event, transfer} = entry;
    const shared = financeHouseholdContribution(entry);
    const label = group?.participants.find(person => person.id === event.schedule.participantId)?.nom || event.schedule.nom;
    plannerRowFinance(contributions, label, [money(budgetCents(shared.montant)), balanceFormatDate(shared.credit), shared.statut].join(" · "),
      [["Occurrence", () => editFinanceContributionOccurrence(account, {event, transfer})]]);
  }
  const total = entries.filter(row => !row.event.excluded).reduce((sum, row) => sum + budgetCents(row.transfer.montant), 0);
  plannerRowFinance(contributions, "Total du mois", money(total), [["Ajouter une règle", () => editFinanceContribution(account)]]);
  for (const rule of rules) plannerRowFinance(contributions, rule.nom, budgetFrequencies[rule.frequence],
    [["Modifier la règle", () => editFinanceContribution(account, rule)]]);
  const list = document.getElementById("joint-charges");
  if (!pending.length) plannerRowFinance(list, "Aucune charge restante", "", []);
  for (const row of pending) plannerRowFinance(list, row.title, [balanceFormatDate(row.date), money(row.cents), row.state].join(" · "),
    [["Voir", () => openBalanceCalendarRow(row)]]);
}
