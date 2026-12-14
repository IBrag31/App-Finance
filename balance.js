"use strict";

const balanceState = {account: "", horizon: 30, marker: 30, masked: false, points: []};
const balanceMoney = cents => euro(cents / 100);
const balancePrimarySections = ["resume", "comptes", "calendrier", "epargne", "plus"];
const balanceDateText = new Intl.DateTimeFormat("fr-FR", {day: "numeric", month: "short", timeZone: "UTC"});
const balanceMonthText = new Intl.DateTimeFormat("fr-FR", {month: "long", year: "numeric", timeZone: "UTC"});
const balanceLongDateText = new Intl.DateTimeFormat("fr-FR", {dateStyle: "long", timeZone: "UTC"});
function balanceFormatDate(value, formatter = balanceLongDateText) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "") || !validDateFinance(value)) return value || "—";
  return formatter.format(new Date(value + "T00:00:00Z"));
}
const balanceMonthLabel = month => {
  const title = balanceFormatDate(month + "-01", balanceMonthText);
  return title.charAt(0).toLocaleUpperCase("fr-FR") + title.slice(1);
};
const balanceDateLabel = date => balanceFormatDate(date, balanceDateText);

function balanceAccountMatches(id) {
  const filter = balanceState.account;
  if (!filter) return true;
  if (filter === "@personnel" || filter === "@joint") {
    const account = financeAccounts().find(row => sameFinanceId(row.id, id));
    return Boolean(account) && (filter === "@joint" ? financeJoint(account) : financePersonal(account));
  }
  return sameFinanceId(id, filter);
}

function selectBalanceAccount(id) {
  balanceState.account = id;
  refreshApp();
}

function selectBalanceHorizon(days) {
  balanceState.horizon = days;
  balanceState.marker = days;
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
  if (balanceState.account && !balanceState.account.startsWith("@") && !accounts.some(account => String(account.id) === balanceState.account)) balanceState.account = "";
  const options = '<option value="">Tous les comptes suivis</option><option value="@personnel">Comptes personnels</option><option value="@joint">Compte joint</option>' + accounts.map(account =>
    `<option value="${escapeFinance(account.id)}">${escapeFinance(account.nom)}</option>`).join("");
  for (const id of ["balance-calendar-account", "balance-week-account"]) {
    const select = document.getElementById(id);
    if (select.innerHTML !== options) select.innerHTML = options;
    select.value = balanceState.account;
  }
}

function renderBalanceSummary() {
  const today = getDateAujourdhui();
  const allAccounts = financeAccounts();
  const accounts = allAccounts.filter(financePersonal);
  const schedules = financeSchedules();
  const credits = financeExternal(window.revenusDetail);
  const expenses = financeExternal(window.depensesDetail);
  syncBalanceFilters(allAccounts);
  const selected = accounts.filter(balanceCurrentAccount);
  const eligible = selected.filter(account => account.date <= today);
  const through = budgetDateOffset(today, balanceState.horizon);
  const projections = eligible.map(account => financeProjection(account, through, schedules, credits, expenses, today));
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
  const real = eligible.length ? projections.reduce((sum, item) => sum + item.real, 0) : null;
  balanceState.points = balanceProjectionDays(projections, today, balanceState.horizon);
  const forecast = balanceState.points.at(-1)?.cents ?? null;
  document.getElementById("balance-total").textContent = real === null ? "—" : balanceMoney(real);
  document.getElementById("balance-forecast").textContent = forecast === null ? "—" : balanceMoney(forecast);
  document.getElementById("balance-period-label").textContent = balanceState.horizon;
  document.getElementById("balance-availability").textContent = !selected.length
    ? "Ajoutez un compte courant pour calculer le solde."
    : eligible.length < selected.length ? "Le solde de référence de certains comptes est postérieur à aujourd’hui." : "";
  const currentMonth = today.slice(0, 7);
  const monthEnd = monthControlsFinance(currentMonth).end;
  const monthly = eligible.map(account => financeProjection(account, monthEnd, schedules, credits, expenses, today));
  const budget = financeBudgetSummary(balanceMonthlyBudget(currentMonth));
  const free = monthly.reduce((sum, item) => sum + item.forecast, 0) - budget.undated;
  const details = [
    monthly.length && "Budget libre prévu en fin de mois · " + balanceMoney(free),
    budget.undated > 0 && "Les dépenses sans date réduisent le budget libre sans modifier la courbe bancaire.",
    (projections.some(item => item.incomplete) || budget.incomplete) && "Prévision partielle · des montants restent à confirmer."
  ].filter(Boolean);
  setText("balance-free-budget", details.join(" "));
  for (const button of document.querySelectorAll("[data-days]")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.days) === balanceState.horizon));
  }
  renderBalanceChart();
  renderBalanceUpcoming(today);
  const alertCount = document.querySelectorAll("#finance-insights li[data-insight]").length;
  document.getElementById("balance-insight-summary").textContent = alertCount
    ? new Intl.NumberFormat("fr-FR").format(alertCount) + (alertCount === 1 ? " alerte à examiner" : " alertes à examiner")
    : "Aucune alerte calculée.";
  const summary=document.getElementById("balance-insight-summary");
  for(const button of [...document.querySelectorAll("#finance-insights [data-insight] button")].slice(0,2)){
    creditAction(summary,button.querySelector("strong").textContent+" ›",button.onclick);
  }
  if(!alertCount) summary.textContent+=" "+document.getElementById("insight-state").textContent;
}

const balanceCalendar = {week: "", weekDay: "", month: "", monthDay: "", allWeek: false};
const balanceWeekdays = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const balanceWeekStart = date => budgetDateOffset(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));

function balanceCalendarEvents(from, through, accountFilter = () => true) {
  const today = getDateAujourdhui();
  const accounts = new Map(financeAccounts().map(row => [String(row.id), row]));
  const actual = budgetActualRows(financeExternal(window.revenusDetail), financeExternal(window.depensesDetail), financeDate);
  const links = new Map(actual.filter(row => row.link).map(row => [row.link, row]));
  const rules = financeSchedules();
  const history = actual.filter(row => row.date <= today);
  const events = budgetOccurrences(rules, from, through, history, financeLabel);
  const knownKeys = new Set(events.map(event => event.key));
  for (const entry of actual.filter(row => row.link && row.date >= from && row.date <= through && !knownKeys.has(row.link))) {
    const rule = rules.find(item => hasScheduleFinance({rapprochement: entry.link}, item));
    if (!rule) continue;
    const original = JSON.parse(entry.link)[1];
    if (!validDateFinance(original)) continue;
    const event = budgetOccurrences([rule], rule.exceptions?.[original]?.date || original,
      rule.exceptions?.[original]?.date || original, history, financeLabel).find(item => item.key === entry.link);
    if (event) { events.push(event); knownKeys.add(event.key); }
  }
  const represented = new Set(events.map(event => event.key));
  const rows = [];
  for (const event of events) {
    const {schedule, date, nature, key} = event;
    const linked = links.get(key);
    const accountId = linked?.account ?? event.compteId;
    if (!accountFilter(accountId)) continue;
    const day = linked?.date || date;
    if (day < from || day > through) { represented.delete(key); continue; }
    const income = budgetIncome(nature);
    const active = !event.excluded && !budgetCreditConfirmed(event,today) && (!linked || linked.date > today) &&
      day > (accounts.get(String(accountId))?.date || "");
    rows.push({key,date: day, title: event.regularisation ? schedule.nom + " · Régularisation" : schedule.nom, cents: linked?.cents ?? event.cents,
      personal: linked?.personal ?? event.personal, category: schedule.categorie,
      icon: schedule.icone || (nature === "credit" ? "credit" : ""), account: accountId, shared: Boolean(linked?.row.commun || (!income && (schedule.commun || schedule.quotePart < 100 || financeJoint(accounts.get(String(accountId)))))),
      exceptional: linked ? financeExpenseExceptional(linked.row) : schedule.exceptionnelle || nature === "exceptionnelle",
      state: budgetChargeStatus(event, linked?.row, today, financeDate), due: active && !income,
      actions: financeOccurrenceActions(event, linked?.row)});
  }
  for (const entry of actual) {
    if (entry.date < from || entry.date > through || represented.has(entry.link) || !accountFilter(entry.account)) continue;
    const future = entry.date > today;
    const actions = [["Modifier", () => entry.income ? modifierRevenu(entry.row) : modifierDepense(window.depensesDetail.indexOf(entry.row))]];
    if (future && !entry.income && !entry.link && entry.row.id != null) {
      actions.push(["Créer une règle associée", () => editFinanceSchedule(null,
        {...entry.row, date: entry.date, sourceId: entry.row.id}, balanceExpenseClass(entry.row) === "unknown" ? "courante" : balanceExpenseClass(entry.row))]);
      const compatible = rules.filter(rule => !budgetIncome(budgetKind(rule)));
      const matches = budgetOccurrences(compatible, entry.date, entry.date, history, financeLabel)
        .filter(event => sameFinanceId(event.compteId, entry.account) && !event.excluded && !links.has(event.key) && event.cents === entry.cents);
      for (const event of matches) actions.push(["Associer à " + event.schedule.nom, () => linkFinanceTransaction(entry.row, event.key)]);
    }
    rows.push({date: entry.date, title: entry.name, cents: entry.cents, personal: entry.personal, category: entry.row.categorie,
      account: entry.account, shared: entry.row.commun, exceptional: !entry.income && financeExpenseExceptional(entry.row), state: future ? "Prévue" : entry.income ? "Encaissée" : "Débitée",
      due: !entry.income && future && entry.date > (accounts.get(String(entry.account))?.date || ""), actions});
  }
  const transfers = financeTransfers();
  for (const entry of financeLedger(transfers)) {
    if (entry.date < from || entry.date > through || !accountFilter(entry.account)) continue;
    const transfer = transfers.find(row => row.id === entry.id);
    rows.push({date: entry.date, title: entry.name, cents: entry.cents, account: entry.account, icon: entry.participation ? "people" : "cycle",
      state: entry.settled && entry.date <= today ? "Constaté" : "Prévu",
      actions: transfer ? [["Voir le virement", () => editFinanceTransfer(transfer)]] : []});
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || String(a.title).localeCompare(String(b.title)));
}

function balanceCalendarAmount(row) {
  return row.cents == null ? "Montant à confirmer" : balanceMoney(row.cents);
}

function balanceCalendarTotal(rows, label) {
  return label + " · " + balanceMoney(rows.reduce((sum, row) => sum + (row.cents ?? 0), 0)) +
    (rows.some(row => row.cents == null) ? " · Montant à confirmer" : "");
}

function openBalanceCalendarRow(row) {
  const details = [balanceDateLabel(row.date), balanceCalendarAmount(row), row.cents == null ? "" : row.state,
    financeAccounts().find(account => sameFinanceId(account.id, row.account))?.nom,
    row.category && balancePlainLabel(row.category),
    row.shared && row.personal != null && "Ma part " + balanceMoney(row.personal), row.exceptional && "Dépense exceptionnelle"].filter(Boolean);
  openModal(row.title || "Opération", '<ul class="finance-list" id="balance-occurrence-detail"></ul>');
  plannerRowFinance(document.getElementById("balance-occurrence-detail"), "Détail", details.join(" · "), row.actions);
}

function renderBalanceCalendarRows(list, rows, dates = false) {
  list.replaceChildren();
  if (!rows.length) plannerRowFinance(list, "Aucune opération pour cette sélection", "", []);
  for (const row of rows) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "balance-calendar-row";
    button.innerHTML = `${balanceIcon(row.icon || financeCategoryIcon(row.category))}
      <span><strong>${escapeFinance(row.title || "Opération")}</strong>${dates ? `<small>${balanceDateLabel(row.date)}</small>` : ""}</span>
      <span class="balance-calendar-money">${balanceCalendarAmount(row)}
        ${row.shared && row.personal != null ? `<small>${balanceIcon("people")}<span>Part personnelle ${balanceMoney(row.personal)}</span></small>` : ""}</span>`;
    button.onclick = () => openBalanceCalendarRow(row);
    item.append(button);
    list.append(item);
  }
}

function balanceCalendarGrid(node, {first, days, selected, title, dates, step, choose, reset, actions = [], weekly = false}) {
  const today = getDateAujourdhui();
  node.innerHTML = `<div class="balance-period" role="group" aria-label="Navigation par période">
    <button class="balance-button" type="button" data-step="-1" aria-label="Période précédente">‹</button>
    <strong aria-live="polite">${title}</strong>
    <button class="balance-button" type="button" data-step="1" aria-label="Période suivante">›</button>
    </div>
    <div class="balance-days">${balanceWeekdays.map(day => `<span>${day}</span>`).join("")}
    ${Array.from({length: days}, (_, index) => {
      const date = budgetDateOffset(first, index);
      if (!date) return "";
      const visible = dates(date);
      return visible ? `<button type="button" data-date="${date}" aria-label="${balanceDateLabel(date)}${visible.due ? ", prélèvement prévu" : ""}"
        aria-pressed="${selected === date}" ${today === date ? 'aria-current="date"' : ""}>${Number(date.slice(8))}<i ${visible.due ? "" : "hidden"}></i></button>` : "<span></span>";
    }).join("")}</div>
    <div class="balance-action-grid">
      <button class="balance-button" type="button" data-today>Aujourd’hui</button>
      ${weekly ? '<button class="balance-button" type="button" data-month-view>Calendrier</button>' : ""}
    </div><div class="balance-calendar-options"></div>`;
  for (const button of node.querySelectorAll("[data-step]")) button.onclick = () => {
    step(Number(button.dataset.step));
    node.querySelector(`[data-step="${button.dataset.step}"]`)?.focus();
  };
  for (const button of node.querySelectorAll("[data-date]")) button.onclick = () => {
    choose(button.dataset.date);
    node.querySelector(`[data-date="${button.dataset.date}"]`)?.focus();
  };
  node.querySelector("[data-today]").onclick = () => {
    reset();
    node.querySelector("[data-today]")?.focus();
  };
  const monthView = node.querySelector("[data-month-view]");
  if (monthView) monthView.onclick = () => showSection("calendrier");
  for (const [label, action, pressed] of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "balance-button";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(pressed));
    button.dataset.periodAction = "";
    button.onclick = () => {
      action();
      node.querySelector("[data-period-action]")?.focus();
    };
    node.querySelector(".balance-calendar-options").append(button);
  }
  let touch = null;
  node.ontouchstart = event => {
    const {clientX, clientY} = event.touches[0];
    touch = [clientX, clientY];
  };
  node.ontouchend = event => {
    if (!touch) return;
    const {clientX, clientY} = event.changedTouches[0];
    const x = clientX - touch[0], y = clientY - touch[1];
    touch = null;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.5) step(x < 0 ? 1 : -1);
  };
}

function renderBalanceUpcoming(today) {
  const state = balanceCalendar;
  state.week ||= balanceWeekStart(today);
  const last = budgetDateOffset(state.week, 6);
  const rows = balanceCalendarEvents(state.week, last, balanceAccountMatches).filter(row => row.due);
  state.weekDay ||= rows.find(row => row.date >= today)?.date || (today >= state.week && today <= last ? today : state.week);
  const selected = state.allWeek ? rows : rows.filter(row => row.date === state.weekDay);
  balanceCalendarGrid(document.getElementById("balance-week"), {first: state.week, days: 7, weekly: true, selected: state.weekDay,
    title: balanceDateLabel(state.week) + " – " + balanceDateLabel(last),
    dates: date => ({due: rows.some(row => row.date === date)}),
    step: amount => { state.week = budgetDateOffset(state.week, amount * 7); state.weekDay = ""; renderBalanceUpcoming(today); },
    choose: date => { state.weekDay = date; state.allWeek = false; renderBalanceUpcoming(today); },
    reset: () => { state.week = balanceWeekStart(today); state.weekDay = today; state.allWeek = false; renderBalanceUpcoming(today); },
    actions: [[state.allWeek ? "Voir le jour" : "Voir la semaine", () => { state.allWeek = !state.allWeek; renderBalanceUpcoming(today); }, state.allWeek]]});
  renderBalanceCalendarRows(document.getElementById("balance-upcoming"), selected, state.allWeek);
  document.getElementById("balance-week-total").textContent = balanceCalendarTotal(selected, state.allWeek ? "Total de la semaine" : "Total du jour");
}

function renderBalanceMonthly() {
  const state = balanceCalendar;
  const today = getDateAujourdhui();
  state.month ||= today.slice(0, 7);
  const from = state.month + "-01";
  const {end} = monthControlsFinance(state.month);
  const first = balanceWeekStart(from);
  const rows = balanceCalendarEvents(from, end, balanceAccountMatches);
  state.monthDay ||= today.startsWith(state.month) ? today : from;
  const selected = rows.filter(row => row.date === state.monthDay);
  balanceCalendarGrid(document.getElementById("balance-month-grid"), {first, days: Math.ceil(
    ((Date.parse(end) - Date.parse(first)) / 86400000 + 1) / 7) * 7, selected: state.monthDay,
    title: balanceMonthLabel(state.month),
    dates: date => date.startsWith(state.month) ? {due: rows.some(row => row.date === date && row.due)} : null,
    step: amount => {
      const month = new Date(from + "T00:00:00Z");
      month.setUTCMonth(month.getUTCMonth() + amount);
      state.month = month.toISOString().slice(0, 7); state.monthDay = ""; renderBalanceMonthly();
    },
    choose: date => { state.monthDay = date; renderBalanceMonthly(); },
    reset: () => { state.month = today.slice(0, 7); state.monthDay = today; renderBalanceMonthly(); }});
  renderBalanceCalendarRows(document.getElementById("finance-calendar"), selected);
  const totals = (items, scope) => balanceCalendarTotal(items.filter(row => row.due), scope);
  document.getElementById("balance-month-total").textContent = totals(rows, "Charges programmées du mois");
  document.getElementById("balance-day-total").textContent = totals(selected, "Prélèvements du jour");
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
  const low = Math.min(...values), high = Math.max(...values);
  const min = low === high ? low - 50 : low;
  const max = low === high ? high + 50 : high;
  const yAt = cents => 106 - (cents - min) / (max - min) * 86;
  const maxIndex = points.length - 1;
  const coordinates = points.map((point, index) => [14 + index * 372 / maxIndex, yAt(point.cents)]);
  const path = coordinates.map(([x, y], index) => index ? `H${x}V${y}` : `M${x} ${y}`).join("");
  const lines = [20, 49, 78, 107].map(y => `<path d="M14 ${y}H386"/>`).join("");
  const zero = min <= 0 && max >= 0 ? `<path class="balance-zero" d="M14 ${yAt(0)}H386"/>` : "";
  chart.innerHTML = `<svg viewBox="0 0 400 128" aria-hidden="true">
    <g class="balance-chart-grid">${lines}</g>${zero}
    <path class="balance-chart-line" d="${path}"/>
    <circle class="balance-chart-marker" cx="14" cy="106" r="4"/></svg>
    <div class="balance-chart-dates"><span>${balanceDateLabel(points[0].date)}</span><span>${balanceDateLabel(points[Math.floor(maxIndex / 2)].date)}</span><span>${balanceDateLabel(points[maxIndex].date)}</span></div>`;
  const range = document.getElementById("balance-chart-day");
  range.max = maxIndex;
  chart.querySelector("svg").onpointerdown = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    inspectBalanceChart(Math.max(0, Math.min(maxIndex, Math.round((400 * (event.clientX - rect.x) / rect.width - 14) * maxIndex / 372))));
  };
  balanceState.chartCoordinates = coordinates;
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
  const dot = document.querySelector("#balance-chart .balance-chart-marker");
  const [x, y] = balanceState.chartCoordinates[index];
  dot.setAttribute("cx", x);
  dot.setAttribute("cy", y);
}

function initBalanceUI() {
  initBalanceVisualViewport();
  for (const control of document.querySelectorAll("[data-continuity-icon]")) {
    control.insertAdjacentHTML("afterbegin", balanceIcon(control.dataset.continuityIcon));
  }
  const glyphs = {
    home: '<path d="m3 10 9-7 9 7v10H3z M9 20v-6h6v6"/>',
    wallet: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-8 8h2m4 0h2"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  for (const node of document.querySelectorAll("[data-glyph]")) {
    if (node.dataset.glyph === "saving") { node.innerHTML = balanceIcon("save"); continue; }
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
