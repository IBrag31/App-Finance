# Balance Beta · Mission 3F

## Audit

La mission part de `7cbd6cb` sur `finance-beta`. Les rapports [3D](RAPPORT-MISSION-3D.md), [3E](RAPPORT-MISSION-3E.md) et [3B](RAPPORT-MISSION-3B.md) ont servi de référence. Le Résumé affichait un solde bancaire et un patrimoine sur deux cartes. Le patrimoine omettait les espèces et ajoutait une ligne de fonds en transit. La courbe utilisait tous les comptes sélectionnés, dont les livrets dans la sélection par défaut, et échantillonnait sept points. La liste des prochaines échéances et le calendrier construisaient leur affichage séparément. Le plafond calculé utilisait aussi les dépenses déjà classées exceptionnelles.

## Parcours et règles

| Avant | Après |
| --- | --- |
| Deux cartes financières | Une carte Patrimoine financier avec comptes courants, épargne bancaire et espèces. Le total est leur somme. Les montants négatifs diminuent le total et la barre répartit les avoirs positifs. Les fonds débités en transit suivent les dates effectivement connues des comptes. |
| Objectifs dispersés visuellement | Une carte avec chiffres, pictogrammes et barres champagne. L’éditeur utilise les objectifs existants. Le mois pilote les revenus et les dépenses courantes, tandis que l’épargne globale correspond aux livrets et aux espèces du jour. |
| Liste des échéances et historique par blocs | Une semaine dans le Résumé et une grille mensuelle dans Calendrier. Elles lisent les mêmes occurrences, les mêmes rapprochements et les mêmes lignes historiques. Les prélèvements actifs donnent un marqueur. L’exclusion le retire, sauf si un autre prélèvement reste attendu ce jour. Les opérations exclues et débitées restent consultables. |
| Courbe de tous les comptes | Courbe quotidienne des comptes courants à 30, 60 ou 90 jours avec point champagne, sélection tactile et curseur accessible. Le solde réel respecte les dates de référence. Un virement entre comptes courants s’annule à consolidation une fois ses deux mouvements intervenus. Un virement vers ou depuis l’épargne affecte le compte courant à la date prévue. |
| Simulation d’un débit sur un compte | Sources courant, livret, espèces et mixte. Comparaison avant/après des soldes, du patrimoine, du budget courant, de l’objectif d’épargne et des estimations LEP. Le risque de découvert est contrôlé par compte jusqu’à 30 jours après l’achat simulé. |

La nature fixe ou variable reste indépendante de la propriété exceptionnelle. Une opération exceptionnelle est conservée dans les mouvements, le calendrier, le total des dépenses et le solde réel. Seul le plafond des dépenses courantes l’exclut. Les dépenses communes montrent le montant bancaire et la quote-part configurée. Aucun remboursement implicite ne rentre dans la projection.

Une ancienne dépense future peut être associée à une échéance compatible ou servir à créer une règle préremplie. L’écriture du lien et de la nouvelle règle est atomique. Un achat financé par le livret peut, après confirmation, créer une échéance et un virement interne associé, avec deux dates de transfert et une date d’achat. Les lignes importées restent rapprochables. Un virement compatible déjà présent peut être sélectionné au lieu d’en créer un autre. La part payée en espèces se simule dans le Résumé et s’enregistre dans Épargne après l’achat. Un achat mixte utilisant des espèces ne peut pas être programmé en un seul geste.

Les projections du Résumé restent limitées aux comptes courants. Les estimations de la simulation restent dans son dialogue. La simulation suppose un seul compte d’épargne source et un seul compte courant de paiement. La courbe est journalière et ne modélise pas l’ordre d’opérations le même jour. Les estimations LEP conservent les limites de la 3B lorsque les dates, les taux ou le capital d’ouverture sont incomplets.

## Graphisme

Le dégradé et les variables de surface 3E du solde consolidé sont repris sans modification dans Patrimoine financier. Les icônes de cartes et de catégories, les progressions et le point du graphique s’appuient sur le champagne commun. Les alertes restent distinctes. Les montants masqués le sont également dans les graphes et les parts proportionnelles du patrimoine. Les boutons de période, les champs et les listes ont été contrôlés en thème clair et sombre.

Les captures fictives avant/après accompagnent la livraison dans `balance-3f-captures.zip`. Les fichiers préfixés `avant-` proviennent de la version 3B. Les fichiers `balance-iphone.png`, `balance-ipad.png`, `balance-mac.png` et `balance-calendrier.png` montrent le résultat sous Chromium.

## Validation

- `node tests/prevision.test.mjs` – 16 tests réussis, dont récurrences, années bissextiles, exclusions, rapprochements, quotes-parts, virements datés et découvert.
- `node tests/lep.test.mjs` – 6 tests réussis sur les dates de valeur, le calcul d’intérêts, les changements de taux, le plafond et la capitalisation.
- `node tests/navigateur.mjs` en version bêta – 35 scénarios réussis avec mise à jour réelle du service worker v8 → v9. La suite couvre IndexedDB, le hors-ligne, le manifeste inchangé, la sauvegarde chiffrée, les imports, le cloisonnement de la démonstration et la navigation. Les nouveaux parcours testent les calendriers, l’association d’une dépense historique future, le financement mixte et l’achat fictif financé par le LEP.
- Cas de référence – Courant 800 €, livret 6 000 €, espèces 500 €, achat 4 000 €. Après virement et achat, courant 800 €, livret 2 000 €, espèces 500 €, patrimoine 3 300 €. Le plafond courant reste inchangé et les intérêts projetés baissent.
- Formats 390 × 844, 820 × 1180 et 1440 × 1000 en clair et sombre. Le geste horizontal a été testé via des événements synthétiques. WebKit et un appareil Apple physique étaient indisponibles.

## Commits et fichiers

1. `d00727e` – Patrimoine et objectifs.
2. `3dd332e` – Calendriers et prochaines échéances.
3. `407ab15` – Périmètre des prévisions.
4. `d31ab3f` – Dépenses exceptionnelles et simulateur.
5. Le commit contenant ce rapport regroupe les finitions, la réutilisation explicite des virements compatibles, la validation et la mise à jour du cache. Son identifiant figure dans le compte rendu de publication.

Fichiers applicatifs modifiés `balance.css`, `balance.js`, `continuite.js`, `depenses.js`, `flux.js`, `index.html`, `lep-ui.js`, `planification.js`, `service-worker.js` et `stockage.js`. Suite Chromium modifiée dans `tests/navigateur.mjs`. IndexedDB, la lecture des sauvegardes et l’identité PWA conservent leur périmètre. Aucun compte réel, frais ou abonnement.
