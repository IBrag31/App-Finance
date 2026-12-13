# Balance Beta · Mission 3F.5.1

## Diagnostic reproduit

Références : Balance `58fa1f5` et Finance+ sur `main` à `48b6303`, consultée en lecture seule. Les rapports 3F.4 et 3F.5 décrivent la restauration, le diagnostic et la présentation mensuelle. L’essai utilise exclusivement des données fictives.

La suite démarre réellement la version publiée 3F.5 dans Chromium. Elle restaure trois dépenses via le parcours de migration et vérifie que les trois lignes sont présentes dans le journal alors que la carte Variables de décembre indique **0 €**.

| Cas fictif | 3F.5 avant correction | 3F.5.1 après correction |
| --- | --- | --- |
| Dépense variable de 70 € sans jour ni mois | Le filtre mensuel la retire malgré sa présence en base. | La ligne et son montant figurent dans **Anciennes dépenses sans date**. Elle n’est imputée à aucun mois tant que sa période reste inconnue. |
| Ligne de 50 € classée historiquement « Variable » avec espaces autour du libellé et date de décembre | Le classement comparait des chaînes exactes. La ligne ne figurait pas dans Variables. | La classification de lecture reconnaît la valeur et affiche la dépense dans Variables. |
| Fixe de 100 €, déplacée de novembre à décembre et classée Variable dans la même modification | La version publiée a bien enregistré `type: variable` et la nouvelle date. Elle a conservé `mois: 2026-11`, plus prioritaire dans le filtre mensuel. La carte de décembre ne bougeait pas. | Une date modifiée actualise le mois lié à la date. Un mois budgétaire explicitement choisi reste prioritaire et modifiable. |
| Dépense ordinaire du même mois, type seul modifié, avec un budget de 600 € fixes et 400 € variables | L’audit n’a pas identifié de défaut général lorsque date, mois et classe sont déjà cohérents. | Le formulaire et le calcul utilisent le même classement. Le cas donne **500 € fixes, 500 € variables et 1 000 € au total**. |

Finance+ cumulait les fixes et variables permanentes indépendamment du mois dans certaines synthèses. Balance conserve les totaux mensuels et n’attribue jamais le même montant permanent à plusieurs mois. Si seul un mois est connu, la dépense figure dans ce mois avec une indication séparée **historique sans jour de débit**. Le calcul du solde bancaire garde la date réelle comme référence. Une ancienne divergence entre date et mois n’est pas écrasée automatiquement, car elle peut être intentionnelle.

L’audit synthétique établit des causes possibles et reproductibles. Il ne permet pas d’identifier la cause exacte sur l’iPhone sans utiliser son diagnostic local. Aucune sauvegarde personnelle n’a été examinée.

## Corrections et protection des données

- `continuite.js` définit le classement commun, avec deux choix principaux, Fixe et Variable, et maintien d’À classer. Les anciens types à sens connu restent lisibles. Un marqueur CB peut coexister avec l’un des deux types. Apple Pay reste défini par la provenance d’import.
- `operations.js`, `depenses.js` et `app.js` partagent la sélection mensuelle pour les cartes, listes, catégories et budget. L’historique sans date reste consultable et modifiable. Une recherche peut retrouver l’écriture indépendamment du mois. Les récurrences non payées restent séparées.
- `depenses.js` actualise le mois en cas de changement de date et expose le mois de classement dans la fiche. Un mois peut être renseigné sans inventer un jour. Les choix Fixe et Variable se font par deux boutons. Le changement de type préserve la part commune, le compte, la catégorie, les dates non éditées, les identifiants et les liens. Une écriture CB reste une écriture CB après classification.
- `migration.js` et `app.js` préservent les périodes et types historiques connus. L’empreinte des anciennes restaurations utilise la normalisation précédente, ce qui évite de réimporter une ligne en raison du nouveau classement. Les imports continuent de confier la classification des opérations inconnues à l’utilisateur.
- `integrite.js` ajoute un comptage local et les raisons de non-inclusion. L’accès se trouve dans **Plus → Réglages → Diagnostic des dépenses**, ainsi que dans **Sauvegardes**. **Comparer une sauvegarde** ouvre la comparaison existante en lecture seule. Les données potentiellement manquantes restent récupérables par sélection explicite, avec le point de retour existant.
- Le cache PWA passe de v14 à v15. La mise à jour applique la correction à la lecture. Aucun script de migration corrective, nouveau solde bancaire ou réécriture automatique des lignes chargées.

## Contrôles

- 18 tests de prévision et 6 tests LEP réussis. Chromium valide 52 scénarios, dont la reproduction sur 3F.5 puis la mise à jour réelle du service worker et la suite de non-régression.
- Le reclassement dans les deux sens est vérifié sur les cartes et dans les listes. La répartition et le total sont vérifiés après changement. Pour une dépense commune fixe de 200 € à 50/50, 100 € passent de Fixes à Variables. La part, le total et le solde du compte commun restent identiques.
- L’essai couvre les 156 écritures fictives existantes, puis un second petit ensemble Finance+ avec anciens identifiants, CB, périodes absentes et mois sans jour. Deux fusions n’ajoutent aucun doublon. Le reclassement, le mois modifié et le moyen de paiement CB persistent après rechargement. Un paiement variable régulier et exceptionnel est programmé sans faux débit.
- WebKit et un iPhone physique n’ont pas été utilisés. Sur l’iPhone, ouvrir d’abord le diagnostic au mois concerné. Si la ligne est marquée sans mois, la retrouver dans **Anciennes dépenses sans date**. Si la date et le mois diffèrent, ouvrir sa fiche et vérifier le **Mois de classement**. Comparer la sauvegarde avant toute récupération si une ligne est encore introuvable.

## Commits

- `abb33e1` fixe le classement, la sélection, la modification et le diagnostic.
- Le commit contenant ce rapport regroupe les scénarios reproductibles et le renouvellement du cache.

Seule `finance-beta` est publiée. Aucun frais ni connexion bancaire réelle.
