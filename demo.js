"use strict";

const financeDemoMode = new URLSearchParams(location.search).get("demo") === "1";
const financeBetaDatabase = financeDemoMode ? "finance-plus-beta-demo" : "finance-plus-beta";
const financeBetaLocalPrefix = financeDemoMode ? "finance-plus-beta-demo:" : "finance-plus-beta:";

function financeDemoData(today = getDateAujourdhui()) {
  const anchor = new Date(today + "T00:00:00Z");
  const monthDate = (offset, day) => {
    const month = new Date(anchor);
    month.setUTCDate(1);
    month.setUTCMonth(month.getUTCMonth() + offset);
    const end = new Date(month);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    month.setUTCDate(Math.min(day, end.getUTCDate()));
    return month.toISOString().slice(0, 10);
  };
  const main = "demo-courant", backup = "demo-secondaire", savings = "demo-epargne";
  const opening = monthDate(-4, 1);
  const recent = monthDate(-1, 25);
  const salary = {id: "demo-salaire", nom: "Salaire fictif", nature: "salaire", compteId: main, date: monthDate(-3, 25), mensuelle: true, montant: 2250};
  const loan = {id: "demo-credit", nom: "Financement vélo fictif", nature: "credit", compteId: main, date: monthDate(-2, 15), fin: monthDate(6, 15), mensuelle: true, montant: 165};
  const power = {id: "demo-electricite", nom: "Électricité fictive", nature: "variable", compteId: main, date: monthDate(-3, 12), mensuelle: true, montant: 85, estimation: "historique",
    exceptions: {[monthDate(0, 12)]: {date: monthDate(0, 15), montant: 103.4, confirmee: true}}};
  const revenues = [-3, -2, -1].map(offset => {
    const date = monthDate(offset, 25);
    return {id: "demo-revenu-" + offset, nom: salary.nom, date, mois: date.slice(0, 7), moisBudget: date.slice(0, 7),
      montant: salary.montant, compteId: main, rapprochement: budgetOccurrenceKey(salary, date)};
  });
  const expenses = [-3, -2, -1].flatMap((offset, index) => {
    const date = monthDate(offset, 12);
    return [{id: "demo-edf-" + index, nom: power.nom, montant: [68, 87, 94][index], date,
      mois: date.slice(0, 7), compteId: main, type: "CB", categorie: "Maison", rapprochement: budgetOccurrenceKey(power, date)},
    {id: "demo-musique-" + index, nom: "Musique fictive", montant: 11.99, date: monthDate(offset, 6),
      mois: date.slice(0, 7), compteId: main, type: "CB", categorie: "Loisirs"}];
  });
  const firstLoan = loan.date;
  expenses.push({id: "demo-debit-credit", nom: loan.nom, montant: 165, date: firstLoan, mois: firstLoan.slice(0, 7),
    compteId: main, type: "CB", categorie: "Financement", rapprochement: budgetOccurrenceKey(loan, firstLoan)});
  const debit = monthDate(-1, 15);
  expenses.push({id: "demo-debit-ouvert", nom: loan.nom, montant: 165, date: debit,
    mois: debit.slice(0, 7), compteId: main, type: "CB", categorie: "Financement"});
  expenses.push({id: "demo-commun", nom: "Courses fictives", montant: 82.4, date: recent, mois: recent.slice(0, 7),
    compteId: main, type: "courante", commun: true, quotePart: 40, categorie: "Courses"});
  const schedules = [salary, loan, power,
    {id: "demo-loyer", nom: "Loyer partagé fictif", nature: "fixe", compteId: main, date: monthDate(0, 5), mensuelle: true, montant: 760, quotePart: 50},
    {id: "demo-reserve", nom: "Réserve voyage fictive", nature: "epargne", compteId: main, date: monthDate(0, 26), mensuelle: true, montant: 100, objectifId: "demo-voyage"},
    {id: "demo-imprevu", nom: "Réparation fictive", nature: "exceptionnelle", compteId: backup, date: monthDate(0, 20), mensuelle: false, montant: 310}];
  return {
    finance_comptes: JSON.stringify([{id: main, nom: "Compte courant fictif", date: opening, solde: 1100, usage: "salaire"},
      {id: backup, nom: "Compte secondaire fictif", date: opening, solde: 120, usage: "variable"},
      {id: savings, nom: "LEP fictif", date: opening, solde: 500, usage: "epargne",
        lep: {banque: "Établissement fictif", taux: [{date: today.slice(0,4) + "-01-01", bps: 250}],
          debut: {date: today.slice(0,4) + "-01-01", cents: 50000}}}]),
    finance_virements: JSON.stringify([{id: "demo-virement", nom: "Épargne fictive", source: main, destination: savings,
      montant: 100, debit: monthDate(-1, 26), credit: monthDate(-1, 27), debite: true, credite: true}]),
    finance_rapprochements: "[]",
    finance_echeances: JSON.stringify(schedules),
    revenusDetail: JSON.stringify(revenues), depensesDetail: JSON.stringify(expenses),
    epargneHistorique: JSON.stringify([{id: "demo-versement", mois: recent.slice(0, 7), montant: 150, type: "versement"}]),
    finance_objectifs_epargne: JSON.stringify([{id: "demo-voyage", nom: "Voyage fictif", emoji: "🌊", montant: 150, cible: 750}]),
    atelier: JSON.stringify([{id: "demo-atelier", appareil: "Tablette fictive", achat: 75, pieces: 20,
      frais: 5, vente: 140, date: recent.slice(0, 7), statut: "vendu"}]),
    categoriesFinance: JSON.stringify(["Financement", "Maison", "Loisirs", "Courses"]),
    especes: "35", objectifRevenus: "2250", objectifDepenses: "1400", objectifEpargne: "100", finance_theme: "auto"
  };
}

function initFinanceBeta() {
  document.getElementById("finance-demo-enter").hidden = financeDemoMode;
  document.getElementById("finance-demo-tools").hidden = !financeDemoMode;
}

async function resetFinanceDemo() {
  if (!financeDemoMode || !confirm("Rétablir les exemples fictifs et remplacer les modifications de cette démonstration ?")) return;
  await financeStore.write(validateFinance(financeDemoData()), true, true);
  window.moisSelectionne = getMoisActuel();
  clearFinanceScenario();
  loadThemeSettings();
  showToast("Démonstration réinitialisée");
}
