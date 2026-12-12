# Balance Beta — Mission 3D

Code livré au commit `9cad8211dd597d614f36684251ed5210a58bac21` sur `finance-beta`. Référence d’audit `6711305` (mission 3C). La stable repose toujours sur `main`.

## Diagnostic et corrections

| Audit | Constat confirmé et changement |
| --- | --- |
| `migration.js` | Le formulaire imposait des choix pour les transactions ressemblantes et regroupait restauration, affectations et création des comptes. Le mode **Restauration complète** propose désormais un aperçu compact et une confirmation unique. Le mode **Fusion intelligente** conserve les lignes ambiguës par défaut et propose une revue facultative avec actions groupées. |
| Paramètres historiques | L’ancienne logique ne chargeait un scalaire que lorsqu’il était absent, donc un zéro par défaut bloquait une valeur historique. La restauration écrase les valeurs présentes dans le fichier. La fusion remplit aussi les zéros par défaut, mais garde les valeurs locales non nulles. Les catégories présentes sont remplacées en restauration complète et réunies en fusion. |
| `stockage.js`, `sauvegarde.js` | Le contrôle de révision, le point de retour, l’écriture et la relecture des données restaurées se font dans une même transaction IndexedDB. L’état en mémoire change après le succès de la transaction. Un test interrompt volontairement l’écriture du journal courant après la demande d’enregistrement du point de retour : aucune des deux écritures n’est validée. |
| `ui.js`, `app.js` | La progression apparaît après sélection du fichier et lors de la validation. Le bouton de confirmation et la fermeture du dialogue sont bloqués pendant l’écriture. Les erreurs restent visibles. Le bilan apparaît après vérification de l’écriture et les vues sont actualisées. |
| Service worker et cache | Le cache bêta v6 remplace le cache précédent sans nettoyer les données. Le test met réellement à jour le service worker de la mission 3C et relit les données précédentes. L’origine, le manifeste PWA, IndexedDB et les noms de stockage sont maintenus. |

Le fichier de l’utilisateur a été reconnu dans son essai Safari selon les volumes signalés. Aucun échec d’écriture de ce fichier ni de la PWA installée n’a été observé directement. Une version en cache, la sélection de fichier dans l’app installée ou une erreur d’écriture affichée seulement brièvement restent des hypothèses. Le navigateur Linux permet de tester le code de sélection, le cache et IndexedDB. Safari, WebKit et un iPhone physique n’étaient pas disponibles pour vérifier ce cas.

## Architecture de migration

- **Complète.** Remplace uniquement les familles historiques présentes dans le fichier. La liste avant/après indique les remplacements. Tous les achats similaires ou identiques du fichier sont conservés. Une opération locale liée à un virement, une échéance ou un appareil Atelier est réutilisée sur correspondance fiable ou conservée en plus du fichier pour protéger son lien. Le bilan indique le nombre de lignes ainsi conservées. Les comptes, virements, échéances et fonctions Balance restent en place.
- **Fusion.** Les identifiants déterministes et le journal protègent des réimportations. Une preuve d’identité utilise l’identifiant original et le contenu concordant, ou une empreinte déjà traitée. Date, heure, moyen de paiement, compte, type, catégorie, libellé et montant affinent la comparaison. L’identité de contenu sans preuve d’origine et la simple ressemblance sont indiquées séparément. Deux achats identiques peuvent tous deux rester en base.
- **Configuration facultative.** Les affectations et soldes de référence sont gérés après restauration. Les groupes Fortuneo, Visa Classic et Swile sont reconnus sans affectation automatique. Le filtre Sans compte permet de retrouver les lignes. Les anciennes charges sans date restent visibles. Les dates ne sont pas inventées et les soldes de référence gardent leur priorité sur les opérations antérieures.
- **Sauvegardes Balance.** La lecture AES-GCM et la fusion des exports chiffrés v2 sont conservées, avec la même vérification transactionnelle. Le retour au point local restaure l’état exact et conserve en retour l’état quitté. Tous ces traitements sont exécutés dans le navigateur.

## Avant et après

| Avant | Après |
| --- | --- |
| Quatre cartes de modules, carte Budget historique, sélecteur mensuel séparé et objectifs individuels recopiés | Une carte Objectifs avec sélecteur mensuel intégré et éditeur commun. Les titres Revenus, Dépenses et Épargne ouvrent les modules. Les objectifs individuels restent dans Épargne. Atelier reste dans Plus. |
| Répétition du montant réel dans la carte de solde | Solde disponible, patrimoine, objectifs, échéances, prévision et Intelligence sont distingués. Le montant projeté est affiché avec le graphique. |
| Couleurs de Finance+ et bouton Ajouter flottant au-dessus du contenu | Palette Balance commune, barres fines bornées, alerte de dépassement, bouton Ajouter intégré à la navigation sur mobile. |
| Métadonnées de revenus dans une longue ligne et icônes de catégories limitées | Nom, montant et compte immédiatement visibles. Mois et statut dans les détails. Icônes SVG locales pour les catégories demandées et sélection personnalisable. |

Les modifications d’un retrait d’épargne historique couvrent le montant, le mois et le motif. Le total d’épargne continue de distinguer livrets, espèces et registre. L’Atelier attend l’écriture effective avant de notifier la réussite. Les coûts, statuts et marges sont maintenus.

## Résultats des tests

- **14 tests de calcul** réussis avec `node tests/prevision.test.mjs`.
- **31 vérifications Chromium** réussies avec `tests/navigateur.mjs`. Périmètre : sélection locale, restauration sur base vide et sur base peuplée, conservation des achats similaires, fusion et actions groupées, réimport, corrections des scalaires par défaut, affectation facultative, annulation et retour, interruption d’écriture, rechargement, soldes de référence, catalogue d’icônes, objectifs, édition épargne, erreur simulée dans l’Atelier et navigation. Les scénarios de sauvegarde chiffrée, imports Apple/CSV, financement, virements, prévision, démonstration isolée et mode hors ligne passent également.
- Contrôles d’affichage Chromium aux formats 390 × 844, 820 × 1180 et 1440 × 1000. Les captures en données fictives incluent `avant-resume-mac.png`, `balance-mac.png`, `balance-iphone.png`, `balance-ipad.png` et `balance-migration.png`.
- La fixture `tests/fixtures/finance-legacy-3d-synthetique.json` contient **10 revenus, 133 dépenses, 14 opérations d’épargne et 3 appareils**, avec catégories, trois objectifs, espèces, IDs absents ou décimaux et plusieurs types de dates et paiements. Aucun fichier réel utilisé.

## Restaurer sur iPhone

1. Dans l’app, aller dans **Plus → Importation → Importer un JSON Finance+**.
2. Choisir le JSON dans Fichiers. Pour une première migration, conserver **Restauration complète**. Vérifier les volumes et déplier **Paramètres et catégories** au besoin.
3. Appuyer sur **Confirmer la restauration** et attendre **Restauration terminée**. Les réglages bancaires peuvent être réalisés ensuite dans **Comptes** ou via le bilan. Les dépenses non affectées se retrouvent dans le filtre **Sans compte**.
4. Si nécessaire, revenir via **Plus → Sauvegardes → Récupérer le point local**. Si l’app installée bloque encore à la sélection, tester la même adresse dans Safari et éviter de vider les données du site. La disponibilité entre Safari et l’app installée dépend de leur conteneur de stockage.

## Mission 3B

Les branches locales et distantes disponibles (`main`, `finance-v2`, `finance-beta`), le journal des commits et les rapports ont été examinés. L’épargne bancaire générique, les virements datés, les soldes de référence et le registre historique sont réutilisables. Aucun moteur d’intérêts ou travail de 3B identifiable n’a été retrouvé. Pour reprendre la mission, il faudra une source officielle des taux datés, des règles de calcul et de capitalisation validées, des dates de valeur confirmées, et des tests de changements de taux et d’années. Les opérations historiques connues seulement au mois doivent rester en dehors d’un calcul de quinzaines tant que leurs dates ne sont pas établies. Aucun moteur d’intérêts n’a été ajouté.

Aucun compte bancaire réel, abonnement ou frais. Les branches `main` et `finance-v2` sont hors du périmètre de publication.
