"use strict";

const lepLatestRate = (config, date) => [...config.taux].filter(rate => rate.date <= date)
  .sort((a, b) => b.date.localeCompare(a.date))[0];

function lepBankMovements(account, today, through) {
  const match = row => sameFinanceId(row.compteId, account.id);
  const external = budgetActualRows(financeExternal(window.revenusDetail), financeExternal(window.depensesDetail), financeDate);
  const rows = external.filter(row => match(row.row));
  const credited = rows.filter(row => row.income && row.row.lepAnnee && row.date <= today)
    .map(row => ({year: row.row.lepAnnee, date: row.date, cents: row.cents}));
  const moves = rows.filter(row => !row.row.lepAnnee).map(row => ({
    id: "operation:" + row.row.id, name: row.name, date: row.date, cents: row.income ? row.cents : -row.cents, actual: row.date <= today
  }));
  for (const leg of financeTransferLegs(financeTransfers())) {
    if (!sameFinanceId(leg.account, account.id)) continue;
    const actual = leg.settled && leg.date <= today;
    moves.push({id: "virement:" + leg.id, name: leg.name, date: actual || leg.date > today ? leg.date : today, cents: leg.cents, actual});
  }
  const linked = new Set(rows.filter(row => row.link && row.date <= through).map(row => row.link));
  const schedules = financeSchedules().filter(rule => sameFinanceId(rule.compteId, account.id));
  const start = account.date < today ? account.date : today;
  for (const event of budgetOccurrences(schedules, start, through, rows.filter(row => row.date <= today), financeLabel)) {
    if (event.excluded || linked.has(event.key) || event.date <= account.date) continue;
    moves.push({date: event.date < today ? today : event.date, cents: event.cents * (budgetIncome(event.nature) ? 1 : -1), actual: false});
  }
  const storedDates = account.lep?.valeurs || {};
  for (const move of moves) if (move.id && storedDates[move.id]) move.valueDate = storedDates[move.id];
  const uncertain = [...financeExternal(window.revenusDetail), ...financeExternal(window.depensesDetail)]
    .some(row => match(row) && !financeDate(row)) ||
    financeStatements().some(row => match(row) && row.ajuste && row.date > account.date);
  return {moves, credited, uncertain};
}

function lepSavingsOverview(account, actual, today = getDateAujourdhui(), additional = []) {
  const {lep} = account;
  const year = today.slice(0, 4);
  const end = year + "-12-31";
  const first = year + "-01-01";
  const rolling = lepAddDay(lepShiftMonth(today.slice(0, 7), 12) + "-01", Number(today.slice(8)) - 1);
  const savings = lepBankMovements(account, today, rolling);
  savings.moves.push(...additional);
  const manual = lep.debut?.date <= today ? lep.debut : null;
  const reference = manual ? lepAddDay(manual.date, -1) : account.date;
  const initial = manual ? manual.cents : budgetCents(account.solde);
  const basis = {opening: initial, reference, rates: lep.taux,
    credited: savings.credited.filter(item => !manual || String(item.year) >= manual.date.slice(0, 4))};
  const known = lepProjection({...basis, through: today, moves: savings.moves.filter(row => row.actual)});
  const annual = lepProjection({...basis, through: end, moves: savings.moves});
  const future = lepProjection({...basis, through: rolling, moves: savings.moves});
  const openingKnown = reference < first;
  const currentKnown = actual != null && reference <= today;
  const counted = savings.credited.filter(item => String(item.year) === year).reduce((sum, item) => sum + item.cents, 0);
  const latest = savings.credited.sort((a, b) => b.date.localeCompare(a.date))[0];
  const currentYear = known.years[year];
  const missing = [];
  if (!openingKnown) missing.push("Solde de départ au 1er janvier ou solde de référence antérieur à l’année");
  if (!lepLatestRate(lep, first) || currentYear?.missing) missing.push("Taux applicables depuis janvier");
  if (savings.uncertain) missing.push("Mouvements ou dates bancaires à vérifier");
  if (!currentKnown) missing.push("Solde de référence actuel");
  return {
    year, actual, missing, rolling, rate: lepLatestRate(lep, today), credited: counted, latest, openingKnown, start: known.start,
    approximate: !manual || !openingKnown || annual.missing || future.missing || savings.uncertain,
    acquired: !missing.length && currentYear?.periods ? currentYear.estimated : null,
    annual: currentKnown && annual.years[year]?.periods ? annual.years[year].estimated : null,
    future: currentKnown && future.periods > known.periods ? Math.max(0, future.estimated - known.estimated) : null,
    capital: currentKnown && future.periods > 0 ? future.capital : null
  };
}

async function saveFinanceLEP(accountId, update) {
  const accounts = financeAccounts();
  const account = accounts.find(row => sameFinanceId(row.id, accountId) && row.usage === "epargne");
  if (!account) throw Error("Le compte d’épargne est introuvable.");
  const lep = update(account.lep || {banque: "", taux: []});
  lepValidateSettings(lep);
  await financeStore.write({finance_comptes: JSON.stringify(accounts.map(row => row === account ? {...row, lep} : row))});
  refreshApp();
}

function editFinanceLEP(account) {
  const today = getDateAujourdhui();
  const config = account.lep;
  const firstEffective = ["01", "16"].includes(today.slice(8)) ? today : lepNextHalf(today);
  const history = config?.taux.map(rate => `<li>${balanceFormatDate(rate.date)} · ${(rate.bps / 100).toLocaleString("fr-FR")} %</li>`).join("") || "";
  financePlannerForm(config ? "Configuration du LEP" : "Activer le suivi LEP", `
    <label>Établissement <input class="modal-input" name="banque" maxlength="100" required value="${escapeFinance(config?.banque)}"></label>
    <label>Taux annuel (%) <input class="modal-input" name="taux" type="number" step="0.01" min="0" max="100" required value="${config ? (lepLatestRate(config, today)?.bps ?? 250) / 100 : 2.5}"></label>
    <label>Date d’entrée en vigueur <input class="modal-input" name="effet" type="date" required value="${firstEffective}"></label>
    <p>La date doit ouvrir une quinzaine, le 1er ou le 16. Chaque taux est conservé à partir de sa date. Un taux futur reste une hypothèse.</p>
    ${history ? `<details><summary>Historique des taux</summary><ul>${history}</ul></details>` : ""}
    <details><summary>Capital bancaire au 1er janvier</summary>
      <label>Année <input class="modal-input" name="annee" type="number" min="1900" max="${today.slice(0,4)}" value="${config?.debut?.date.slice(0,4) || today.slice(0,4)}"></label>
      <label>Capital au début de l’année (€) <input class="modal-input" name="capital" type="number" min="0" step="0.01" value="${config?.debut ? config.debut.cents / 100 : ""}"></label>
      <label><input name="reset" type="checkbox"> Retirer le solde de départ renseigné</label>
      <p>Utilisez un relevé bancaire. Un solde de départ sert au calcul des intérêts. Il ne modifie pas le solde actuel de Balance.</p>
    </details>`,
  async data => {
    const banque = data.get("banque").trim();
    const effet = data.get("effet");
    const bps = lepCents(data.get("taux"));
    const capital = data.get("capital");
    const annee = data.get("annee");
    if (!banque || !finiteFinance(data.get("taux")) ||
      (capital !== "" && (!finiteFinance(capital) || Number(capital) < 0 ||
       !/^\d{4}$/.test(annee) || annee > today.slice(0, 4)))) throw Error("Vérifiez le taux ou le capital initial.");
    await saveFinanceLEP(account.id, existing => {
      const updated = {...existing, banque, taux: [...existing.taux.filter(rate => rate.date !== effet), {date: effet, bps}]
        .sort((a, b) => a.date.localeCompare(b.date))};
      if (data.has("reset")) delete updated.debut;
      else if (capital !== "") updated.debut = {date: annee + "-01-01", cents: lepCents(capital)};
      return updated;
    });
  });
}

function editLEPValueDate(account) {
  const {moves} = lepBankMovements(account, getDateAujourdhui(), getDateAujourdhui());
  const dated = moves.filter(row => row.actual && row.id).sort((a,b) => b.date.localeCompare(a.date));
  if (!dated.length) { showToast("Aucun mouvement bancaire daté sur ce livret."); return; }
  financePlannerForm("Date de valeur LEP", `
    <label>Mouvement bancaire <select class="modal-input" name="mouvement">${dated.map(row =>
      `<option value="${escapeFinance(row.id)}">${balanceFormatDate(row.date)} · ${escapeFinance(row.name)} · ${balanceMoney(row.cents)}</option>`).join("")}</select></label>
    <p id="lep-value-default"></p>
    <label>Date relevée <input class="modal-input" name="valeur" type="date"></label>
    <p>Laissez vide pour appliquer la règle de quinzaine.</p>`,
  async data => {
    const move = dated.find(row => row.id === data.get("mouvement"));
    const value = data.get("valeur");
    if (!move || value && (!validDateFinance(value) ||
      !(move.cents < 0 ? ["01", "16"].includes(lepAddDay(value, 1).slice(8)) : ["01", "16"].includes(value.slice(8))))) {
      throw Error("La date de valeur doit correspondre à une limite de quinzaine.");
    }
    await saveFinanceLEP(account.id, existing => {
      const valeurs = {...existing.valeurs};
      if (value) valeurs[move.id] = value;
      else delete valeurs[move.id];
      return {...existing, valeurs};
    });
  });
  const form = document.getElementById("finance-planner-form");
  const update = () => {
    const item = dated.find(row => row.id === form.elements.mouvement.value);
    form.elements.valeur.value = item.valueDate || "";
    document.getElementById("lep-value-default").textContent = "Règle standard : " + balanceFormatDate(lepValueDate(item.date, item.cents < 0));
  };
  form.elements.mouvement.addEventListener("change", update);
  update();
}

function recordFinanceLEPInterest(account) {
  const today = getDateAujourdhui();
  const eligible = financeExternal(window.revenusDetail).filter(row => sameFinanceId(row.compteId, account.id) &&
    !row.lepAnnee && !row.rapprochement && financeDate(row) && financeDate(row) <= today);
  financePlannerForm("Enregistrer des intérêts crédités", `
    <p>Associez un crédit déjà enregistré si vous avez importé la ligne bancaire.</p>
    <label>Crédit existant <select class="modal-input" name="existing"><option value="">Enregistrer un nouveau crédit bancaire</option>
      ${eligible.map(row => `<option value="${escapeFinance(row.id)}">${escapeFinance(row.nom)} · ${financeDate(row)} · ${euro(row.montant)}</option>`).join("")}</select></label>
    <label>Année des intérêts <input class="modal-input" name="annee" type="number" min="1900" max="${today.slice(0,4)}" required value="${Number(today.slice(0,4)) - 1}"></label>
    <label>Date constatée <input class="modal-input" name="date" type="date" max="${today}" required value="${today}"></label>
    <label>Montant crédité (€) <input class="modal-input" name="montant" type="number" min="0.01" step="0.01" required></label>`,
  async data => {
    const year = Number(data.get("annee"));
    const date = data.get("date");
    const amount = Number(data.get("montant"));
    const existing = eligible.find(row => sameFinanceId(row.id, data.get("existing")));
    if (!Number.isInteger(year) || year < 1900 || year > Number(today.slice(0,4)) ||
      !validDateFinance(date) || date > today || date < year + "-12-31" ||
      !finiteFinance(data.get("montant")) || lepCents(amount) <= 0) throw Error("Vérifiez l’année et le crédit constaté.");
    if (window.revenusDetail.some(row => sameFinanceId(row.compteId, account.id) && row.lepAnnee === year)) {
      throw Error("Des intérêts sont déjà enregistrés pour cette année.");
    }
    if (data.get("existing") && (!existing || financeDate(existing) !== date || lepCents(existing.montant) !== lepCents(amount))) {
      throw Error("La date et le montant doivent correspondre à la ligne bancaire sélectionnée.");
    }
    if (!existing && eligible.some(row => financeDate(row) === date && lepCents(row.montant) === lepCents(amount))) {
      throw Error("Un crédit compatible existe. Associez la ligne bancaire.");
    }
    const updated = existing ? window.revenusDetail.map(row => row === existing ? {...row, lepAnnee: year} : row)
      : [...window.revenusDetail, {id: financeId(), nom: "Intérêts LEP crédités", montant: amount, date,
        mois: date.slice(0,7), moisBudget: date.slice(0,7), compteId: String(account.id), lepAnnee: year}];
    await financeStore.write({revenusDetail: JSON.stringify(updated)});
  });
  const form = document.getElementById("finance-planner-form");
  form.elements.existing.addEventListener("change", () => {
    const row = eligible.find(item => sameFinanceId(item.id, form.elements.existing.value));
    if (row) {
      form.elements.date.value = financeDate(row);
      form.elements.montant.value = row.montant;
    }
  });
}

function renderFinanceLEPCard(container, account, actual) {
  const metrics = lepSavingsOverview(account, actual);
  const card = document.createElement("article");
  card.className = "balance-lep-card";
  const display = cents => cents == null ? "Indisponible" : balanceMoney(cents);
  const percent = actual == null ? null : Math.max(0, Math.min(100, actual / lepCeiling * 100));
  card.innerHTML = `
    <div class="balance-panel-heading"><h3>${balanceIcon("save")}${escapeFinance(account.nom)}</h3><span>${escapeFinance(account.lep.banque)}</span></div>
    <p>Capital actuel</p><strong class="balance-hero-total balance-savings-amount">${display(actual)}</strong>
    <p>Taux annuel configuré · ${metrics.rate ? (metrics.rate.bps / 100).toLocaleString("fr-FR") + " %" : "Non applicable à cette date"}</p>
    <div class="balance-action-grid"></div>
    ${percent == null || balanceState.masked ? "" : `<div class="balance-objective-progress"><progress max="100" value="${percent}" aria-label="Plafond des versements"></progress></div>
      <p>${actual >= lepCeiling ? "Plafond des versements atteint" : "Capacité de versement " + balanceMoney(lepAvailableDeposit(actual))} · plafond 10 000 €</p>`}
    <h3>Intérêts du LEP</h3>
    <dl class="balance-lep-values">
      <div><dt>Intérêts gagnés à ce jour (estimation)</dt><dd>${metrics.missing.length ? "Historique à compléter" : metrics.acquired == null ? "Aucune quinzaine terminée" : display(metrics.acquired)}</dd></div>
      <div><dt>Intérêts crédités · ${metrics.year}</dt><dd>${display(metrics.credited)}</dd></div>
      <div><dt>Intérêts estimés au 31 décembre</dt><dd>${display(metrics.annual)}</dd></div>
      <div><dt>Intérêts estimés · 12 prochains mois</dt><dd>${display(metrics.future)}</dd></div>
      <div><dt>Capital projeté au ${balanceFormatDate(metrics.rolling)}</dt><dd>${display(metrics.capital)}</dd></div>
    </dl>
    ${metrics.missing.length ? `<p>${metrics.missing.join(" · ")}</p><button class="balance-button" data-complete type="button">Compléter l’historique</button>` : ""}
    <p>${metrics.latest ? "Dernier crédit constaté · " + display(metrics.latest.cents) + " · " + balanceFormatDate(metrics.latest.date) + ". " : ""}
      Les taux futurs restent hypothétiques.</p>
    <details class="balance-help"><summary>Comprendre la projection</summary><p>Le capital projeté inclut les versements, les retraits et les intérêts capitalisés au 31 décembre. L’estimation des douze prochains mois inclut aussi les intérêts gagnés après cette date, jusqu’au ${balanceFormatDate(metrics.rolling)}.</p></details>
    <button class="balance-button" data-simulate type="button">Simuler mes intérêts</button>
    <details class="balance-savings-details"><summary>Paramètres du livret</summary><div class="balance-inline-actions"></div></details>`;
  const addActions = (parent, actions) => {
    for (const [label, icon, action] of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "balance-button balance-labelled-action";
      button.innerHTML = balanceIcon(icon) + escapeFinance(label);
      button.onclick = action;
      parent.append(button);
    }
  };
  addActions(card.querySelector(".balance-action-grid"), [
    ["Versement", "in", () => editFinanceTransfer(null, {destination: account.id, nom: "Versement LEP"})],
    ["Retrait", "out", () => editFinanceTransfer(null, {source: account.id, nom: "Retrait LEP"})],
    ["Historique", "history", () => showFinanceAccountMovements(account)]
  ]);
  addActions(card.querySelector(".balance-inline-actions"), [
    ["Taux et solde de départ", "edit", () => editFinanceLEP(account)],
    ["Dates de valeur", "history", () => editLEPValueDate(account)],
    ["Intérêts crédités", "cash", () => recordFinanceLEPInterest(account)]
  ]);
  const complete = card.querySelector("[data-complete]");
  if (complete) complete.onclick = () => {
    const settings = card.querySelector("details");
    settings.open = true;
    settings.querySelector("button").focus();
  };
  card.querySelector("[data-simulate]").onclick = () => openFinanceLEPSimulator(account, actual);
  container.append(card);
}

function openFinanceLEPSimulator(account, actual) {
  const first = lepShiftMonth(getDateAujourdhui().slice(0,7), 1) + "-01";
  const rate = (lepLatestRate(account.lep, first)?.bps ?? 250) / 100;
  openModal("Simuler l’épargne LEP", `
    <form id="lep-simulator">
      <label>Capital initial (€) <input class="modal-input" name="capital" type="number" min="0" step="0.01" required value="${actual == null ? "" : actual / 100}"></label>
      <label>Versement mensuel (€) <input class="modal-input" name="mensuel" type="number" min="0" step="0.01" required value="0"></label>
      <label>Taux hypothétique (%) <input class="modal-input" name="taux" type="number" min="0" max="100" step="0.01" required value="${rate}"></label>
      <label>Projection <select class="modal-input" name="duree"><option>1</option><option>3</option><option>5</option></select> ans</label>
      <label>Objectif facultatif (€) <input class="modal-input" name="objectif" type="number" min="0" step="0.01"></label>
      <label>Retraits exceptionnels <textarea class="modal-input" name="retraits" placeholder="AAAA-MM-JJ;montant en euros, un retrait par ligne"></textarea></label>
      <p>Simulation à compter du ${first}. Le taux saisi est une hypothèse.</p>
      <button class="modal-button">Calculer</button>
    </form><p id="lep-simulation-status" role="status"></p><div id="lep-simulation-result"></div>`);
  const form = document.getElementById("lep-simulator");
  const status = document.getElementById("lep-simulation-status");
  const result = document.getElementById("lep-simulation-result");
  form.onsubmit = event => {
    event.preventDefault();
    result.replaceChildren();
    try {
      const withdrawals = form.elements.retraits.value.trim().split(/\r?\n/).filter(Boolean).map(line => {
        const [date, text, extra] = line.split(";").map(value => value.trim());
        const amount = text?.replace(",", ".");
        if (!validDateFinance(date) || extra != null || !finiteFinance(amount) || lepCents(amount) <= 0) throw Error("Format de retrait invalide.");
        return {date, cents: lepCents(amount)};
      });
      const value = name => lepCents(form.elements[name].value);
      const simulated = lepSimulate({opening: value("capital"), monthly: value("mensuel"), bps: value("taux"),
        years: Number(form.elements.duree.value), start: first, withdrawals, goal: value("objectif")});
      result.innerHTML = `<dl class="balance-lep-values"><div><dt>Versements</dt><dd>${balanceMoney(simulated.deposits)}</dd></div>
        <div><dt>Intérêts cumulés estimés</dt><dd>${balanceMoney(simulated.interest)}</dd></div>
        <div><dt>Capital final capitalisé</dt><dd>${balanceMoney(simulated.capital)}</dd></div>
        <div><dt>Objectif</dt><dd>${simulated.goalDate || (value("objectif") ? "Hors horizon" : "Non renseigné")}</dd></div></dl>`;
      if (!balanceState.masked) {
        const max = Math.max(1, ...simulated.points.map(point => point.capital));
        const graph = document.createElement("ul");
        graph.className = "finance-list balance-lep-graph";
        for (const point of simulated.points) {
          plannerRowFinance(graph, point.date, balanceMoney(point.capital), []);
          const bar = document.createElement("progress");
          bar.max = max;
          bar.value = point.capital;
          bar.setAttribute("aria-label", "Capital au " + point.date);
          graph.lastElementChild.firstElementChild.append(bar);
        }
        result.append(graph);
      }
      status.textContent = "Simulation calculée. Aucune opération enregistrée.";
    } catch (error) {
      status.textContent = error.message;
    }
  };
}
