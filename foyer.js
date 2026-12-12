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

function financeRecordRevision(previous, author, fields) {
  const now = new Date().toISOString();
  return {...previous, ...fields, creeLe: previous?.creeLe || now, modifieLe: now,
    revision: (previous?.revision || 0) + 1, ...(author ? {auteurId: author} : {})};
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
