# Balance Beta · Mission 3F.5

## Audit de Finance+

Références : `main` à `48b6303` en lecture seule et `finance-beta` à `430c92a`. Les rapports 3F.3 et 3F.4 ont guidé la continuité. Les six fichiers historiques ont été lus directement avec `git show`.

- `index.html` et `ui.js` présentaient les cartes comme des raccourcis vers des listes distinctes, avec retour et mois commun.
- `depenses.js` ouvrait un formulaire court, séparait les vues fixes, variables et CB, et donnait accès aux actions d’édition et de suppression depuis l’historique.
- `app.js` regroupait les dépenses par catégorie et tenait compte du mois historique. Le type CB servait aussi à représenter les imports Apple Pay à l’époque.
- `revenus.js` utilisait le mois budgétaire pour la synthèse. Balance garde la vue sur six mois.
- `styles.css` montrait une hiérarchie basée sur les tuiles, les listes et les fenêtres. La palette et les composants de Balance restent la référence graphique.

## Comportements repris

La page Dépenses suit l’ordre Finance+ avec navigation mensuelle, import Apple Pay, quatre raccourcis, répartition, historique et paiements réguliers. Le bouton d’ajout ouvre directement le formulaire. Chaque tuile ouvre une liste nommée. La sélection du mois reste la même lorsqu’on ferme la liste. Une catégorie ouvre la liste correspondante. Le formulaire de création et celui de modification partagent les mêmes champs principaux. Les options avancées restent repliées et le formulaire propose la part configurée pour le compte commun.

La page principale donne les montants du budget personnel. Les comptes concernés, les dates personnalisées, les anciennes opérations CB, les dépenses exceptionnelles et les autres critères restent accessibles dans les listes et leurs filtres. Sur une fiche commune, le montant total, Ma part et le compte sont affichés. L’accès depuis le compte commun montre les débits intégraux. L’anneau reste accessible dans Analyses, tandis que la page Dépenses reprend les lignes par catégorie de Finance+.

Le registre **Paiements réguliers** conserve les paiements ignorés dans le mois et les paiements arrêtés via le filtre historique. Il ouvre les fiches et les actions existantes. La modification et le retour à la liste conservent le mois sélectionné. Les commandes emploient notamment **Déjà payé**, **À payer**, **Ma part**, **Montant habituel** et **Ignorer ce mois-ci**. Le Résumé conserve ses cartes, son affichage et ses calculs.

## Différences financières conservées

- Finance+ incluait l’ensemble des dépenses fixes et variables dans certaines synthèses, même lorsque le mois sélectionné différait, alors qu’il filtrait les CB par mois. Balance limite les tuiles au mois d’origine des opérations. Le test compare les mêmes sélections avant de comparer ce comportement historique différent.
- Les dépenses communes utilisent la part configurée. Dans la fixture Finance+ à 50/50, les montants par mois et par type sont cohérents à la précision du centime. La participation au compte commun conserve son statut de virement et les paiements Apple Pay ne sont jamais ajoutés une deuxième fois au total.
- Apple Pay utilise la provenance locale du véritable import. Les anciens CB à provenance inconnue restent accessibles via la liste Apple Pay ou les filtres de l’historique. Une classification fixe ou variable reste indépendante de cette provenance.
- Les dépenses exceptionnelles figurent dans les listes réelles et la répartition quand elles appartiennent au mois. Leur exclusion du plafond habituel est conservée.
- La récupération sélective et le diagnostic d’intégrité restent disponibles sans nouvelle restauration. Les formats IndexedDB, sauvegarde et manifeste sont conservés.

## Comptes

Les comptes courants présentent **Solde actuel**, **Solde prévu au** dernier jour du mois courant et l’accès aux mouvements. La fiche précise comment le dernier solde renseigné et les mouvements sont utilisés. Le LEP garde son montant, son taux configuré et son accès à Épargne. Le compte commun garde son tableau de bord, avec paiements restants et participations à recevoir. Le solde prévu reste calculé par le moteur sur tous ses mouvements, indépendamment des lignes résumées dans la carte. Les sections Virements et Contrôles de solde restent à leur place.

## Vérification

- 18 tests de prévision, 6 tests LEP et 48 scénarios Chromium réussis.
- Le jeu de 156 écritures fictives repris de 3F.4 compare types, parts communes, totaux mensuels et différences de périmètre historique. La suite confirme qu’une opération Apple Pay classée variable reste unique dans le total, que les quatre tuiles et les catégories ouvrent leurs listes, et que les dépenses sans compte restent visibles. Elle couvre également la restauration, le diagnostic et la récupération sélective, les imports, les comptes communs, le hors-ligne et le cache v13 vers v14.
- Les formats iPhone, iPad et Mac ont été émulés sous Chromium. Le déplacement de la barre au défilement et l’ouverture de la recherche font partie de la suite. Le clavier natif, le mode standalone et les orientations d’un iPhone physique restent à vérifier. Aucun WebKit n’a été utilisé.
- Captures avant/après, toutes fictives, dans `balance-3f5-captures.zip`. Les fichiers préfixés `avant-` proviennent de 3F.4.

## Commits

1. `f9fe2aa` – Audit fonctionnel.
2. `941265a` – Structure Dépenses et quatre raccourcis.
3. `3b09cf6` – Catégories et historiques.
4. `142d3ee` – Formulaire partagé.
5. `4191a7f` – Comptes.
6. `367d16c` – Vocabulaire.
7. `6ce6686` – Navigation et finitions.
8. Le commit contenant ce rapport regroupe les tests et le renouvellement PWA.

Aucune modification de `main` ni de `finance-v2`. Aucun frais, abonnement ni connexion bancaire réelle.
