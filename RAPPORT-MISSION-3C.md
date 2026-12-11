# Balance Beta — Mission 3C

## Audit comparatif

Références : `main` au commit `48b6303`, `finance-beta` au commit `ff7583b`. Les fichiers historiques ont été comparés entre ces deux références.

| Fichiers audités | Constat et suite |
| --- | --- |
| `app.js`, `ui.js` | La bêta avait déjà un stockage transactionnel, une navigation accessible et des calculs par compte. Le masque, les raccourcis clavier, l’isolation et les protections du stockage sont réutilisés. Les agrégats d’épargne et de dépenses mensuelles ont été clarifiés. |
| `revenus.js` | Le mois budgétaire était calculé automatiquement et l’édition des deux mois manquait. Le formulaire commun permet de choisir les deux mois et d’affecter un compte, avec les protections des revenus rapprochés. |
| `depenses.js` | Les imports, les catégories et la quote-part étaient présents. Une vue filtrable et un accès aux analyses ont été ajoutés. Une charge fixe sans date reste visible comme référence historique sans être assimilée à un débit du mois. |
| `epargne.js` | Le registre historique conservait les versements, retraits et motifs. Il reste séparé des soldes des livrets. Le total de l’écran utilise les comptes marqués Épargne et les espèces. |
| `atelier.js` | Les statuts, coûts et marges ont été repris. Le bénéfice réalisé et l’estimation des appareils invendus s’affichent séparément. Les liens bancaires sont optionnels et ne créent aucun mouvement. |
| `index.html`, `styles.css`, `balance.css` | Les modules historiques présentaient des surfaces, contrôles et icônes de générations différentes. Les surfaces, listes et formulaires adoptent la charte émeraude de Balance. Une bibliothèque d’icônes vectorielles couvre les modules et catégories, tout en conservant les libellés historiques en base. |

## Changements techniques

- Les cinq onglets sont conservés. Plus donne accès à Atelier, Financements, Analyses, Balance Intelligence, Importation, Sauvegardes, Réglages et À propos. Les liens de Résumé et Comptes restent disponibles.
- Le registre d’espèces enregistre les nouveaux ajouts, retraits et ajustements datés. L’ancien solde est conservé sans créer d’opération fictive. Les versements et retraits d’un livret passent par les virements internes de Balance, avec un champ libellé ou motif.
- La sauvegarde historique est lue localement et validée avant écriture. Les identifiants déterministes distinguent les occurrences. Les décisions déjà enregistrées persistent et un nouvel import du même fichier ne réinsère pas ses lignes. Les doublons potentiels demandent une décision. Les lignes ignorées à cette étape ne suppriment aucune ligne existante.
- Les affectations groupées et individuelles couvrent notamment Fortuneo, Visa Classic et Swile. Les opérations non affectées se retrouvent dans le filtre **Sans compte**. Les lignes sans date restent visibles sans entrer dans le calcul d’un solde bancaire. Les références datées s’appuient sur le contrôle de fin de journée existant.
- Le point local permet de revenir exactement à l’état précédent après une confirmation. L’état que l’on quitte est conservé comme nouveau point local. Les sauvegardes chiffrées v2 et leur fusion restent disponibles.
- Les identifiants du manifeste PWA, les bases IndexedDB, les icônes officielles et l’origine privée restent identiques. Le cache bêta est renouvelé. Le moteur de prévision reste inchangé.

## Procédure de migration utilisateur

1. Dans **Plus → Sauvegardes**, exporter une sauvegarde chiffrée de l’état courant.
2. Choisir **Plus → Importation → Importer un JSON Finance+** et sélectionner le fichier historique. Le fichier reste sur l’appareil.
3. Vérifier les volumes, créer les comptes manquants si nécessaire avec le solde de fin de journée et sa date, puis confirmer les affectations. Laisser Swile sans compte bancaire lorsque les paiements ne proviennent pas d’un compte suivi.
4. Examiner les lignes ressemblantes et choisir lesquelles conserver. Les charges fixes sans débit et les motifs de récurrence sont signalés pour vérification dans le calendrier.
5. Confirmer. Vérifier les totaux et la liste **Sans compte**. En cas d’erreur, ouvrir **Sauvegardes → Récupérer le point local** et confirmer le retour à l’état précédent.

## Validation et limites

- **14 tests de calcul** avec `node tests/prevision.test.mjs` et **24 vérifications Chromium** avec `tests/navigateur.mjs`.
- La fixture `tests/fixtures/finance-legacy-synthetique.json` contient uniquement des données fictives. Les vérifications couvrent la migration complète, les chaînes numériques, la quote-part, les dates françaises et ISO, les ID décimaux et absents, le réimport, les soldes de référence, l’épargne historique, les espèces, les marges et les liens Atelier.
- Les tests Chromium contrôlent les modules aux formats iPhone 390 × 844, iPad 820 × 1180 et Mac 1440 × 1000, ainsi que l’actualisation depuis le build 3A, le cache hors ligne, l’isolation et IndexedDB. Des captures en données fictives accompagnent la livraison.
- Aucun module de calcul des intérêts de la mission 3B n’a été retrouvé dans les branches auditées. Les intérêts acquis et estimés sont signalés comme indisponibles. L’installation native sur appareil Apple n’a pas été vérifiée.
- Aucun fichier ou compte bancaire réel utilisé. Aucun frais engagé.
