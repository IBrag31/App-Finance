"use strict";

const balanceState = {account: "", horizon: 30, marker: 6, masked: false, points: []};
const balanceMoney = cents => euro(cents / 100);
const balancePrimarySections = ["resume", "comptes", "calendrier", "epargne", "plus"];
const balanceDateText = new Intl.DateTimeFormat("fr-FR", {day: "numeric", month: "short", timeZone: "UTC"});
const balanceMonthText = new Intl.DateTimeFormat("fr-FR", {month: "long", year: "numeric", timeZone: "UTC"});
const balanceMonthLabel = month => balanceMonthText.format(new Date(month + "-01T00:00:00Z"));
const balanceDateLabel = date => balanceDateText.format(new Date(date + "T00:00:00Z"));

function balanceAccountMatches(id) {
  return !balanceState.account || String(id) === balanceState.account;
}

function selectBalanceAccount(id) {
  balanceState.account = id;
  refreshApp();
}

function selectBalanceHorizon(days) {
  balanceState.horizon = days;
  balanceState.marker = 6;
  renderBalanceSummary();
}

function selectBalanceMonth(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < "0001-01") return;
  window.moisSelectionne = month;
  refreshApp();
}

function toggleBalanceMask() {
  balanceState.masked = !balanceState.masked;
  document.body.classList.toggle("balance-masked", balanceState.masked);
  const control = document.getElementById("balance-mask");
  control.setAttribute("aria-pressed", String(balanceState.masked));
  control.textContent = balanceState.masked ? "Afficher les montants" : "Masquer les montants";
  refreshApp();
  control.focus();
}

function openBalanceQuick() {
  openModal("Ajouter à Balance", '<div class="balance-menu" id="balance-quick-actions"></div>');
  const list = document.getElementById("balance-quick-actions");
  for (const [label, action] of [
    ["Nouvelle dépense", openAddDepense], ["Nouveau revenu", openAddRevenu],
    ["Nouveau virement interne", () => editFinanceTransfer()], ["Nouvelle échéance", () => editFinanceSchedule()]
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => {
      if (typeof navigator.vibrate === "function") navigator.vibrate(12);
      action();
    };
    list.append(button);
  }
  list.querySelector("button").focus();
}

function syncBalanceFilters(accounts) {
  if (balanceState.account && !accounts.some(account => String(account.id) === balanceState.account)) balanceState.account = "";
  const options = '<option value="">Tous les comptes</option>' + accounts.map(account =>
    `<option value="${escapeFinance(account.id)}">${escapeFinance(account.nom)}</option>`).join("");
  for (const id of ["balance-calendar-account"]) {
    const select = document.getElementById(id);
    if (select.innerHTML !== options) select.innerHTML = options;
    select.value = balanceState.account;
  }
  document.getElementById("balance-calendar-month").value = getMoisBudget();
}

function renderBalanceSummary() {
  const today = getDateAujourdhui();
  const accounts = financeAccounts();
  const schedules = financeSchedules();
  const credits = financeExternal(window.revenusDetail);
  const expenses = financeExternal(window.depensesDetail);
  syncBalanceFilters(accounts);
  const selected = accounts.filter(account => balanceAccountMatches(account.id));
  const eligible = selected.filter(account => account.date <= today);
  const project = date => eligible.map(account => financeProjection(account, date, schedules, credits, expenses, today,
    financeScenario?.compteId === String(account.id) ? financeScenario : null));
  const known = accounts.filter(account => account.date <= today);
  const partition = balanceWealth(known.map(account => ({usage: account.usage,
    cents: financeProjection(account, today, schedules, credits, expenses, today)?.real ?? 0})), budgetCents(window.especes));
  for (const [id, value] of Object.entries(partition)) {
    document.getElementById("balance-" + id + "-total").textContent = balanceMoney(value);
  }
  const bar = document.getElementById("balance-wealth-bar");
  bar.replaceChildren();
  const segments = ["current", "savings", "cash"];
  if (!balanceState.masked) for (const key of segments.filter(key => partition[key] > 0)) {
    const segment = document.createElement("span");
    segment.className = "wealth-" + key;
    segment.style.flexGrow = partition[key];
    bar.append(segment);
  }
  document.getElementById("balance-wealth-note").textContent =
    known.length < accounts.length ? "Certains soldes de référence sont postérieurs à aujourd’hui."
      : !accounts.length ? "Aucun compte bancaire configuré."
      : !balanceState.masked && segments.some(key => partition[key] < 0) ? "La barre répartit les avoirs positifs." : "";
  const real = eligible.length ? project(today).reduce((sum, item) => sum + item.real, 0) : null;
  balanceState.points = eligible.length ? Array.from({length: 7}, (_, index) => {
    const date = budgetDateOffset(today, Math.round(index * balanceState.horizon / 6));
    const cents = index === 0 ? real : project(date).reduce((sum, item) => sum + item.forecast, 0);
    return {date, cents};
  }) : [];
  const forecast = balanceState.points.at(-1)?.cents ?? null;
  document.getElementById("balance-total").textContent = real === null ? "—" : balanceMoney(real);
  document.getElementById("balance-forecast").textContent = forecast === null ? "—" : balanceMoney(forecast);
  document.getElementById("balance-period-label").textContent = balanceState.horizon;
  document.getElementById("balance-availability").textContent = !selected.length
    ? "Ajoutez un compte pour calculer le solde."
    : eligible.length < selected.length ? "Le solde de référence de certains comptes est postérieur à aujourd’hui." : "";
  for (const button of document.querySelectorAll("[data-days]")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.days) === balanceState.horizon));
  }
  renderBalanceChart();
  renderBalanceUpcoming(today, schedules, credits, expenses);
  const alertCount = document.querySelectorAll("#finance-insights li[data-insight]").length;
  document.getElementById("balance-insight-summary").textContent = alertCount
    ? new Intl.NumberFormat("fr-FR").format(alertCount) + (alertCount === 1 ? " alerte à examiner" : " alertes à examiner")
    : "Aucune alerte calculée.";
}

function renderBalanceUpcoming(today, schedules, credits, expenses) {
  const list = document.getElementById("balance-upcoming");
  list.replaceChildren();
  const actual = budgetActualRows(credits, expenses, financeDate);
  const linked = new Map(actual.filter(row => row.link).map(row => [row.link, row]));
  const accounts = financeAccounts();
  const end = budgetDateOffset(today, 90);
  const recent = budgetDateOffset(today, -30);
  const events = budgetOccurrences(schedules.filter(rule => balanceAccountMatches(rule.compteId)),
    recent, end, actual.filter(row => row.date <= today), financeLabel)
    .filter(event => !budgetIncome(event.nature) && !event.excluded && !linked.has(event.key) &&
      event.date > (accounts.find(row => String(row.id) === event.schedule.compteId)?.date || ""))
    .map(event => ({date: event.date, title: event.schedule.nom, cents: event.cents, category: event.schedule.categorie,
      account: event.schedule.compteId, icon: event.schedule.icone, state: budgetChargeStatus(event, null, today, financeDate)}));
  for (const row of actual) if (!row.income && !row.link && row.date > today && row.date <= end && balanceAccountMatches(row.account)) {
    events.push({date: row.date, title: row.name, cents: row.cents, account: row.account, category: row.row.categorie, state: "À venir"});
  }
  if (!events.length) plannerRowFinance(list, "Aucun prélèvement dans les 90 prochains jours", "", []);
  for (const event of events.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)) {
    const name = accounts.find(row => String(row.id) === String(event.account))?.nom;
    plannerRowFinance(list, event.title, [balanceDateLabel(event.date), balanceMoney(event.cents),
      event.category && balancePlainLabel(event.category), name, event.state].filter(Boolean).join(" · "),
      [["Voir", () => {
        selectBalanceMonth(event.date.slice(0, 7));
        showSection("calendrier");
        document.getElementById("balance-day-" + event.date)?.setAttribute("open", "");
      }]]);
    list.lastElementChild.querySelector("strong").insertAdjacentHTML("afterbegin", balanceIcon(event.icon || financeCategoryIcon(event.category)));
  }
}

function renderBalanceChart() {
  const chart = document.getElementById("balance-chart");
  const points = balanceState.points;
  document.getElementById("balance-chart-control").hidden = !points.length || balanceState.masked;
  if (!points.length || balanceState.masked) {
    chart.replaceChildren();
    chart.textContent = balanceState.masked ? "Montants masqués" : "La prévision apparaîtra après l’ajout d’un compte.";
    document.getElementById("balance-chart-value").textContent = "";
    return;
  }
  const values = points.map(point => point.cents);
  const min = Math.min(...values), spread = Math.max(100, Math.max(...values) - min);
  const coordinates = points.map((point, index) => [14 + index * 62, 106 - (point.cents - min) / spread * 86]);
  const path = coordinates.map(([x, y]) => x + "," + y).join(" ");
  const lines = [20, 49, 78, 107].map(y => `<path d="M14 ${y}H386"/>`).join("");
  const dots = coordinates.map(([x, y], index) => `<circle data-point="${index}" cx="${x}" cy="${y}" r="4"/>`).join("");
  chart.innerHTML = `<svg viewBox="0 0 400 128" aria-hidden="true">
    <g class="balance-chart-grid">${lines}</g>
    <polygon class="balance-chart-fill" points="14,107 ${path} 386,107"/>
    <polyline class="balance-chart-line" points="${path}"/>
    <g class="balance-chart-dots">${dots}</g></svg>
    <div class="balance-chart-dates"><span>${balanceDateLabel(points[0].date)}</span><span>${balanceDateLabel(points[3].date)}</span><span>${balanceDateLabel(points[6].date)}</span></div>`;
  chart.querySelector("svg").onpointerdown = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    inspectBalanceChart(Math.max(0, Math.min(6, Math.round((400 * (event.clientX - rect.x) / rect.width - 14) / 62))));
  };
  inspectBalanceChart(balanceState.marker);
}

function inspectBalanceChart(index) {
  const point = balanceState.points[index];
  if (!point || balanceState.masked) return;
  balanceState.marker = Number(index);
  const range = document.getElementById("balance-chart-day");
  const label = balanceDateLabel(point.date) + " · " + balanceMoney(point.cents);
  range.value = index;
  range.setAttribute("aria-valuetext", label);
  document.getElementById("balance-chart-value").textContent = label;
  for (const dot of document.querySelectorAll("#balance-chart [data-point]")) {
    dot.classList.toggle("selected", dot.dataset.point === String(index));
  }
}

function initBalanceUI() {
  for (const control of document.querySelectorAll("[data-continuity-icon]")) {
    control.insertAdjacentHTML("afterbegin", balanceIcon(control.dataset.continuityIcon));
  }
  const glyphs = {
    home: '<path d="m3 10 9-7 9 7v10H3z M9 20v-6h6v6"/>',
    wallet: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-8 8h2m4 0h2"/>',
    saving: '<path d="m12 3 8 6-8 12L4 9zM4 9h16"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  for (const node of document.querySelectorAll("[data-glyph]")) {
    node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${glyphs[node.dataset.glyph]}</svg>`;
  }
  document.addEventListener("keydown", event => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
      document.getElementById("finance-shell").inert || event.target.closest("input, textarea, select, [contenteditable]")) return;
    const target = balancePrimarySections[Number(event.code.replace("Digit", "")) - 1];
    if (target || event.code === "KeyN") {
      event.preventDefault();
      if (target) showSection(target);
      else openBalanceQuick();
    }
  });
}
