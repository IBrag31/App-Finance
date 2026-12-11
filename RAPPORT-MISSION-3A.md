# Balance Beta — Mission 3A

Base auditée et publiée avant la mission : `b856405` sur `finance-beta`. L’audit a identifié des comptes configurables, un solde bancaire de référence daté, une prévision, les cycles de salaire, un calendrier, les imports et le rapprochement des échéances. Ces parcours sont réutilisés. Les entrées Revenus, Dépenses et Crédits ont été retirées de Plus après regroupement dans les vues concernées. Les raccourcis du Résumé ont été conservés.

## Organisation et calculs

| Parcours | Résultat |
| --- | --- |
| Comptes | Nom, usage, solde de référence de fin de journée et date configurables. Les comptes existants sans usage sont traités comme courants. Onglet Comptes pour les mouvements, les soldes réel et prévisionnel, et les contrôles de solde. |
| Patrimoine | Le Résumé sépare les comptes courants, les comptes d’épargne et le patrimoine financier total. Ce total couvre les comptes suivis dont le solde de référence est disponible et les fonds internes déjà débités qui restent en transit. |
| Virements | Une inscription locale et un UUID relient le débit et le crédit. Chaque date et état constaté peuvent être saisis séparément. Un mouvement prévu affecte la prévision. Un mouvement constaté affecte le réel selon la date et le solde de référence. |
| Imports et rapprochements | Dans Comptes, associer une ligne à un côté du virement après vérification du compte, du montant et de la date. La transaction bancaire d’origine reste en base. Une fois identifiée comme interne, elle quitte les totaux de revenus et dépenses externes et son effet bancaire est porté par le virement. Une ligne déjà associée à une échéance ou à un virement ne peut être réutilisée. |
| Répartition du salaire | Affiche le cycle depuis le dernier salaire jusqu’à la veille du suivant, le salaire réellement enregistré, les charges restantes, le budget variable, le solde déjà disponible, le versement d’épargne et la réserve. Le montant maximal découle du minimum projeté sur le compte de salaire, après le versement d’épargne. Le montant proposé est borné par ce maximum et le besoin du compte variable. Les minima par compte sont visibles sur la partie connue du cycle et sur le reste du cycle. |
| Contrôle bancaire | Compare un solde de fin de journée saisi au solde calculé. Enregistre le constat, permet d’inspecter les mouvements et, avec confirmation explicite, d’ajouter un ajustement distinct. Sur la date d’ouverture, le parcours renvoie à la vérification du solde de référence. |
| Dépenses et calendrier | Types fixes, variables, récurrents et exceptionnels, avec les états prévu, confirmé et débité. Le calendrier contient les échéances, les virements, les ajustements et l’accès aux financements. Les échéances récurrentes se planifient mensuellement. |

L’assistant enregistre seulement des virements **prévus** après confirmation. Il bloque l’enregistrement si le salaire reçu est absent ou si les minima projetés sur le reste du cycle ne satisfont pas la réserve ou la solvabilité. Les contrôles portent sur les soldes de fin de journée. La réserve et les montants souhaités se configurent dans le formulaire à chaque calcul. L’identification d’un mouvement importé comme virement reste manuelle. Les lignes importées ont besoin d’un rapprochement explicite avant d’être reclassées.

## Conservation des données

Les identifiants IndexedDB, localStorage et PWA, l’origine privée et les icônes de Balance sont conservés. Les deux collections ajoutées sont optionnelles et intégrées aux sauvegardes chiffrées v2. Les données existantes restent en place à la mise à jour. Le jeu fictif 3A apparaît au premier lancement de la démonstration ou sur réinitialisation de sa base dédiée. Le moteur de prévision a été étendu pour accepter des mouvements internes signés et exposer une trajectoire et des minima quotidiens. Les règles existantes de rapprochement et de calcul des revenus et dépenses restent en vigueur.

## Validation

- **14 tests de calcul** avec `node tests/prevision.test.mjs`, dont dates de virement distinctes, conservation du montant, solde de référence, minima et limite de répartition, ajustements et schémas de sauvegarde.
- **22 vérifications Chromium** avec `tests/navigateur.mjs`, dont la mise à jour depuis `b856405`, la persistance IndexedDB, le hors ligne, l’association des deux lignes importées, le reclassement sans double comptage, la sauvegarde chiffrée, l’assistant salaire et l’ajustement explicite.
- Captures avec des données fictives de la démonstration, aux formats 390 × 844, 820 × 1180 et 1440 × 1000, ainsi que les vues Comptes et Répartition.
- Aucun compte bancaire réel connecté. Aucun virement réel, achat ou abonnement supplémentaire.

## Fichiers

`flux.js` et `flux-ui.js` contiennent les flux et leurs parcours. `prevision.js` intègre le registre aux calculs et expose les minima. `stockage.js` et `sauvegarde.js` valident et sauvegardent les nouvelles données. `app.js`, `revenus.js`, `depenses.js`, `balance.js`, `planification.js`, `ui.js`, `index.html` et `balance.css` intègrent les parcours existants. `demo.js`, `service-worker.js` et les deux suites de tests couvrent la démonstration, le hors ligne et la validation.
