# Mission 2 — livraison de Finance+

## État de départ

La branche locale `finance-v2` et la branche distante étaient alignées sur `b272083`. Le seul commit de la mission 2 était alors `b272083`, descendant de `4a45793`. Le répertoire de travail était propre. Les contrôles n’ont retrouvé aucun changement local en attente de publication. Les compléments de ce rapport s’ajoutent à cet historique.

## Fonctionnalités

| Périmètre | Résultat |
| --- | --- |
| Prévision publiée | Cycles de salaire, comptes et soldes de référence, revenus futurs, soldes réel et prévisionnel, budget libre, quote-part et réserves d’épargne. |
| Variables | Estimation saisonnière et historique, montants confirmés ou réellement débités et modification d’une occurrence sans réécrire la règle. |
| Calendrier et simulation | Revenus, prélèvements et échéances bornées. Projections de fin de mois et d’année. La simulation exceptionnelle affiche aussi son effet sur la prévision du mois sélectionné. |
| Crédits & Financements | Vue dédiée, création, échéancier par contrat, compteur des mensualités rapprochées et ouvertes, montant des échéances ouvertes, fin prévue et rapprochement depuis l’échéancier. Une échéance passée sans opération rapprochée reste à vérifier. |
| Finance+ Intelligence | Alertes locales sur le découvert, le budget libre négatif, les mensualités passées à vérifier et les débits variables supérieurs à la prévision calculée. Les suggestions de récurrences sont accessibles dans le même volet. |
| Conservation et hors ligne | Les vues relisent les échéances et transactions déjà enregistrées. Les compléments utilisent la structure IndexedDB et les sauvegardes chiffrées existantes. Le cache PWA inclut le nouveau module. |

Le montant des échéances ouvertes est la somme des versements prévus à rapprocher. Le calcul du capital restant dû à partir d’un taux, d’un tableau d’amortissement ou d’un contrat bancaire est hors du périmètre du module livré. Finance+ Intelligence utilise des règles explicables exécutées dans le navigateur. EDF Tempo conserve son import local facultatif par fichier JSON. Les parcours réels sur Home Assistant et iCloud Drive restent à valider sur ces environnements.

## Vérifications

- `node tests/prevision.test.mjs` couvre neuf cas, dont la fin du crédit, le compteur après report, la date réelle des débits et les alertes.
- `FINANCE_URL=http://127.0.0.1:3001/ node tests/navigateur.mjs` couvre onze scénarios Chromium, dont la création d’un financement, le rapprochement et son effet sur le compteur, l’intelligence, les sauvegardes, IndexedDB et le hors ligne.
- La syntaxe JavaScript et `git diff --check` ont été contrôlés.

## Fichiers du complément

- `financement.js` — calcul du compteur, échéancier et alertes.
- `planification.js` — intégration du tableau de bord et impact de la simulation.
- `index.html` et `service-worker.js` — nouvelles vues et chargement hors ligne.
- `tests/prevision.test.mjs` et `tests/navigateur.mjs` — couverture automatisée.
- `RAPPORT-MISSION-2.md` — audit et résultats.
