
// =========================
// UTILS DATE
// =========================

// =========================
// LOGIQUE
// =========================

function balancePersonalRevenues() {
  const joint = new Set(financeAccounts().filter(financeJoint).map(row => String(row.id)));
  return financeExternal(window.revenusDetail).filter(row => !joint.has(String(row.compteId)));
}

function getRevenusDuMois(mois){

  return balancePersonalRevenues()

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
  return balancePersonalRevenues()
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
  const rows = balancePersonalRevenues().filter(row => history || (row.moisBudget || row.mois) === month)
    .sort((a,b) => String(b.moisBudget || b.mois || "").localeCompare(String(a.moisBudget || a.mois || "")));
  list.replaceChildren();
  setText("balance-income-list-title", history ? "Toutes les opérations" : "Opérations · " + balanceMonthLabel(month));
  if (!rows.length) plannerRowFinance(list, "Aucun revenu pour cette période", "", []);
  for (const row of rows) {
    const account = financeAccounts().find(item => sameFinanceId(item.id, row.compteId));
    balanceOperationRow(list, {title:row.nom || "Revenu", amount:row.montant, date:financeDate(row) || row.mois,
      detail:account?.nom || "Sans compte", icon:"in", open:() => showBalanceIncome(row)});
  }
  renderBalanceIncomeMonths(month);
  setText("revenusMois", euro(getRevenusDuMois(month)));
  setText("revenusPage", euro(getTotalRevenus()));
  setText("moisActuelLabel", balanceMonthLabel(month));
  const objective = Number(financeStore.getItem("objectifRevenus") || 0);
  const metric = balanceObjectiveProgress(getRevenusDuMois(month), objective);
  setText("balance-income-target", objective ? "Objectif " + euro(objective) +
    (balanceState.masked ? "" : " · " + metric.percent + " %") : "Objectif non défini");
  const progress = document.getElementById("balance-income-progress");
  progress.hidden = !objective || balanceState.masked;
  progress.value = metric.progress;
  setText("balance-income-remaining", metric.remaining == null || balanceState.masked ? "" :
    metric.remaining <= 0 ? "Objectif atteint" : "Reste à percevoir · " + euro(metric.remaining));
}

function showBalanceIncome(row) {
  openModal(row.nom || "Revenu", '<ul class="finance-list" id="balance-income-operation"></ul>');
  const list = document.getElementById("balance-income-operation");
  plannerRowFinance(list, "Montant", euro(row.montant), []);
  plannerRowFinance(list, "Mois de perception", row.mois ? balanceMonthLabel(row.mois) : "Non renseigné", []);
  plannerRowFinance(list, "Mois budgétaire", row.moisBudget || row.mois ? balanceMonthLabel(row.moisBudget || row.mois) : "Non renseigné", []);
  if (financeDate(row)) plannerRowFinance(list, "Encaissement enregistré", balanceFormatDate(financeDate(row)), []);
  plannerRowFinance(list, "Actions", row.rapprochement ? "Rapproché" : "Enregistré", [["Modifier", () => modifierRevenu(row)]]);
}

function renderBalanceIncomeMonths(selected) {
  const current = getDateAujourdhui().slice(0,7);
  const recent = Array.from({length:6}, (_, i) => {
    const date = new Date(current + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() - i);
    const month = date.toISOString().slice(0,7);
    return {month, cents:budgetCents(getRevenusDuMois(month))};
  });
  const total = recent.reduce((sum,row) => sum + row.cents,0), max = Math.max(1, ...recent.map(row => row.cents));
  setText("balance-income-six-total", "Six mois budgétaires · " + balanceMoney(total));
  setText("balance-income-six-average", "Moyenne mensuelle enregistrée · " + balanceMoney(total / 6));
  const chart = document.getElementById("balance-income-chart"), list = document.getElementById("balance-income-six-months");
  chart.hidden = balanceState.masked;
  chart.replaceChildren(); list.replaceChildren();
  const select = month => {
    document.getElementById("balance-income-history").checked = false;
    selectBalanceMonth(month);
  };
  if (!chart.hidden) for (const {month,cents} of [...recent].reverse()) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(selected === month));
    button.setAttribute("aria-label", balanceMonthLabel(month) + " · " + balanceMoney(cents));
    button.innerHTML = `<span style="height:${Math.max(0,cents / max * 100)}%"></span><small>${month.slice(5)}</small>`;
    button.onclick = () => select(month);
    chart.append(button);
  }
  for (const {month,cents} of recent) balanceOperationRow(list, {title:balanceMonthLabel(month), amount:cents / 100, icon:"history",
    detail:month === current ? "Mois en cours · montant provisoire" : "", open:() => select(month)});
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
    const rows = revenu ? window.revenusDetail.map(row => row.id === revenu.id ? updated : row) : [...window.revenusDetail, updated];
    await financeStore.write({revenusDetail:JSON.stringify(rows)});
  });
  const button = document.getElementById("balance-delete-transaction");
  if (button) button.onclick = async () => {
    if (!confirm("Supprimer ce revenu ?")) return;
    button.disabled = true;
    try {
      await financeStore.write({revenusDetail:JSON.stringify(window.revenusDetail.filter(row => row.id !== revenu.id))});
      refreshApp();
      closeModal();
    } catch (error) {
      balanceOperationError(error.message);
    } finally { button.disabled = false; }
  };
}
