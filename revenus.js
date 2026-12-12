
// =========================
// UTILS DATE
// =========================

// =========================
// LOGIQUE
// =========================

function getRevenusDuMois(mois){

  return financeExternal(window.revenusDetail).filter(row => !financeJoint(financeAccounts().find(account => sameFinanceId(account.id, row.compteId))))

    .filter(r => {

      return (

        r.moisBudget ||

        r.mois

      ) === mois;

    })

    .reduce(

      (sum, r) =>

        sum + (Number(r.montant) || 0),

      0

    );

}

function getTotalRevenus(){
  return financeExternal(window.revenusDetail).filter(row => !financeJoint(financeAccounts().find(account => sameFinanceId(account.id, row.compteId))))
    .reduce((sum, r) => sum + (Number(r.montant) || 0), 0);
}

// =========================
// RENDER
// =========================

function renderRevenusPage() {
  const list = document.getElementById("revenusList");
  const month = getMoisBudget();
  document.getElementById("balance-income-month").value = month;
  const history = document.getElementById("balance-income-history").checked;
  const rows = financeExternal(window.revenusDetail).filter(row => history || (row.moisBudget || row.mois) === month)
    .sort((a, b) => String(b.moisBudget || b.mois || "").localeCompare(String(a.moisBudget || a.mois || "")));
  list.replaceChildren();
  if (!rows.length) plannerRowFinance(list, "Aucun revenu pour cette période", "", []);
  for (const row of rows) {
    const account = financeAccounts().find(item => sameFinanceId(item.id, row.compteId));
    plannerRowFinance(list, row.nom || "Revenu", "", [["Ouvrir", () => modifierRevenu(row)]]);
    const entry = list.lastElementChild.firstElementChild;
    entry.querySelector("strong").insertAdjacentHTML("afterbegin", balanceIcon("wallet"));
    const primary = document.createElement("p");
    primary.className = "balance-income-primary";
    const amount = document.createElement("strong");
    amount.textContent = euro(row.montant);
    const bank = document.createElement("span");
    bank.textContent = account?.nom || "Sans compte";
    primary.append(amount, bank);
    const details = document.createElement("details");
    details.innerHTML = "<summary>Détails du revenu</summary>";
    const dates = document.createElement("dl");
    for (const [label, value] of [
      ["Perception", row.mois ? formatMois(row.mois) : "Non renseignée"],
      ["Mois budgétaire", row.moisBudget || row.mois ? formatMois(row.moisBudget || row.mois) : "Non renseigné"],
      ["Statut", row.rapprochement ? "Rapproché" : "Enregistré"]
    ]) {
      const term = document.createElement("dt"), definition = document.createElement("dd");
      term.textContent = label;
      definition.textContent = value;
      dates.append(term, definition);
    }
    details.append(dates);
    entry.append(primary, details);
  }
  setText("revenusMois", euro(getRevenusDuMois(month)));
  setText("revenusPage", euro(getTotalRevenus()));
  setText("moisActuelLabel", formatMois(month));
  const objective = Number(financeStore.getItem("objectifRevenus") || 0);
  const metric = balanceObjectiveProgress(getRevenusDuMois(month), objective);
  setText("balance-income-target", objective ? "Objectif " + euro(objective) +
    (balanceState.masked ? "" : " · " + metric.percent + " %") : "Objectif non défini");
  const progress = document.getElementById("balance-income-progress");
  progress.hidden = !objective || balanceState.masked;
  progress.value = metric.progress;
}

function openAddRevenu() {
  modifierRevenu(null);
}

function modifierRevenu(revenu) {
  const month = revenu?.mois || getMoisBudget();
  financePlannerForm(revenu ? "Modifier le revenu" : "Ajouter un revenu", `
    <label>Nom <input class="modal-input" name="nom" required value="${escapeFinance(revenu?.nom)}"></label>
    <label>Montant (€) <input class="modal-input" name="montant" type="number" min="0.01" step="0.01" required value="${escapeFinance(revenu?.montant)}"></label>
    <label>Mois de perception <input class="modal-input" type="month" name="mois" required value="${escapeFinance(month)}"></label>
    <label>Mois budgétaire <input class="modal-input" type="month" name="moisBudget" required value="${escapeFinance(revenu?.moisBudget || month)}"></label>
    ${transactionFieldsFinance(revenu, true)}
    ${revenu ? '<button id="balance-delete-transaction" class="balance-button" type="button">Supprimer</button>' : ""}`,
  async data => {
    const bank = readTransactionFieldsFinance(revenu, true);
    if (!bank) throw Error("Vérifiez la date de l’opération et le compte.");
    const nom = data.get("nom").trim(), montant = Number(data.get("montant"));
    const mois = data.get("mois"), moisBudget = data.get("moisBudget");
    if (!nom || !finiteFinance(montant) || budgetCents(montant) <= 0 ||
      !validDateFinance(mois + "-01") || !validDateFinance(moisBudget + "-01")) throw Error("Revenu invalide.");
    if (revenu?.lepAnnee && (bank.compteId !== String(revenu.compteId) || !validDateFinance(bank.date) ||
      bank.date < revenu.lepAnnee + "-12-31")) throw Error("Conservez le livret et une date de crédit valide pour ces intérêts.");
    if (revenu?.rapprochement && (bank.compteId !== String(revenu.compteId) ||
      bank.date !== revenu.date || budgetCents(montant) !== budgetCents(revenu.montant))) {
      throw Error("Annulez d’abord le rapprochement de ce revenu.");
    }
    const updated = {...revenu, ...bank, id: revenu?.id ?? financeId(), nom, montant: budgetCents(montant) / 100, mois, moisBudget};
    window.revenusDetail = revenu ? window.revenusDetail.map(row => row.id === revenu.id ? updated : row) : [...window.revenusDetail, updated];
    await saveAll();
  });
  const button = document.getElementById("balance-delete-transaction");
  if (button) button.onclick = async () => {
    if (!confirm("Supprimer ce revenu ?")) return;
    window.revenusDetail = window.revenusDetail.filter(row => row.id !== revenu.id);
    await saveAll();
    refreshApp();
    closeModal();
  };
}
