# Balance Bêta · Mission 3G

## Audit

La branche `finance-beta` part de `d86434f`. Les rapports 3F.6 à 3F.6.3 documentent les références sans date, les groupes et paliers, le compte commun et les transactions de suppression dans IndexedDB. Ces mécanismes alimentent toujours les écrans. Les modifications portent sur leur présentation, les parcours et les agrégations destinées aux graphiques d’analyse.

L’audit a relevé des commandes de tailles et de contrastes différents, un bloc de marque redondant sur Résumé, des montants réunis en longues chaînes et des usages différents de la même information selon la rubrique. Les contrôles visuels ont aussi révélé une loupe trop sombre en thème clair et un débordement du calendrier avec du texte agrandi. Ces deux cas ont été corrigés.

## Parcours et écrans

| Rubrique | Modifications |
| --- | --- |
| Résumé | Les cinq cartes gardent leur ordre. Le bloc de marque est retiré. Toute ligne d’objectif ouvre sa rubrique. Les boutons du patrimoine se répartissent sur la largeur. Les trois commandes du calendrier hebdomadaire sont alignées. Les soldes et le budget libre sont séparés. Les compteurs Intelligence sont partagés avec le centre. |
| Comptes | Cartes en deux colonnes lorsque la largeur le permet, solde actuel plus visible et commandes alignées en bas. Le risque daté ouvre sa fiche. La synthèse des financements suit le périmètre sélectionné. Les commandes de virement et de contrôle de solde restent accessibles. |
| Revenus | Sélecteur commun, ajout accessible depuis l’en-tête et mois courts dans le diagramme. Les barres sélectionnent le mois budgétaire. Le mois en cours est indiqué dans la liste. |
| Dépenses | Les états Déjà payé, Programmé et Sans date de paiement ont chacun leur montant. Les filtres, références sans date, associations et actions existantes sont conservés. Les raccourcis ont une icône circulaire et un libellé. |
| Calendrier | Sélecteur commun, jours sélectionnés arrondis, repères distincts, filtre de compte et raccourci Financements intégré. |
| Financements | Synthèse séparant contrats actifs, mensualités, échéances restantes et variation du budget. Les groupes, tris et horizons sont conservés. Les cartes individuelles utilisent un titre compact et une barre champagne. |
| Épargne | Les quatre cartes gardent leur ordre. Les actions du LEP et des espèces sont regroupées. Le réglage de l’objectif global ouvre l’éditeur centralisé. Les horizons du LEP sont précisés. |
| Plus | Quatre groupes de destinations et des lignes avec icônes et chevrons. L’aide clavier se trouve dans Réglages, sur les écrans adaptés. |
| Atelier | Une synthèse à cinq indicateurs et des fiches compactes avec vente, coût et bénéfice. La marge agrégée masquait la séparation réalisé et potentiel et incluait aussi les appareils sans prix de vente. L’indicateur retiré reste calculé pour les affichages existants qui en dépendent. Les actions Modifier et Supprimer restent dans la fiche. |
| Analyses | Sections Revenus, Dépenses, Répartition, Épargne et Comparaison. Périodes de 3, 6 ou 12 mois. Les barres affichent leur valeur sur sélection et signalent les mois sans mouvement. Les dépenses utilisent les opérations effectivement datées et la part personnelle. L’épargne reflète les mouvements historiques du registre, sans reconstruire un capital bancaire ancien. |
| Intelligence | Situation, centre d’attention, échéances à anticiper et suggestions. Les filtres Toutes, Risques et À vérifier agissent sur les alertes, tandis que les compteurs gardent la vue d’ensemble. Les variations proviennent du calcul des paliers et des fins de financement. |
| Réglages, Importation, Sauvegardes et À propos | En-têtes et actions harmonisés. L’éditeur utilise les mêmes clés d’objectifs. Les thèmes, la visibilité des montants, l’icône et les commandes de restauration restent disponibles. |

## Composants et calculs

Les boutons d’action circulaires font au moins 44 px. Les actions textuelles utilisent des capsules ou une icône circulaire accompagnée d’un libellé. Les contrôles partagent une palette, des états de focus, un sélecteur mensuel, des barres champagne et des listes compactes. Les graphiques de répartition conservent leurs nuances par catégorie. Les vues Analyses, Intelligence et Plus disposent d’une grille à deux colonnes sur écran large. La navigation flottante conserve ses marges de sécurité.

Le test LEP couvre un horizon glissant qui dépasse le dernier 31 décembre. L’estimation d’intérêts inclut les quinzaines gagnées jusqu’à la fin de l’horizon, tandis que le capital projeté inclut les crédits capitalisés et les mouvements prévus. Le libellé date explicitement ce capital et une aide explique les hypothèses. Le moteur, les dates de valeur et le taux configuré sont conservés.

Le manifeste, la base IndexedDB et les formats de sauvegarde sont conservés. Le cache PWA v21 inclut le script de présentation des analyses. Aucun compte réel, renseignement bancaire ou frais n’est intervenu.

## Validation

- 45 tests Node réussis sur les prévisions, le LEP, les groupes et les suppressions.
- 57 scénarios Chromium réussis sur les fichiers déployés et 6 contrôles visuels supplémentaires pendant la validation, dont objectifs et navigation, compteurs, groupes, sauvegarde chiffrée, restauration, mise à jour du service worker, démarrage hors ligne et persistance. Les fiches de revenus, d’épargne, d’espèces, d’appareils, de financements, de virements et de comptes ont fait l’objet de suppressions fictives suivies d’un rechargement. Les scénarios de suppression de dépenses couvrent aussi la recherche, la liste filtrée, les échecs et les protections de la 3F.6.3.
- Affichage clair et sombre sous Chromium à 390, 820 et 1 440 px. Les quinze vues ont également été vérifiées à 320 × 680 px avec une taille de texte de 20 px, et à 844 × 390 px avec une taille de texte de 18 px. Contrôles de navigation fixe, de syntaxe et `git diff --check`.

## Captures sur données fictives

- [Résumé](docs/3g/resume.png) · [Comptes](docs/3g/comptes.png) · [Revenus](docs/3g/revenus.png) · [Dépenses](docs/3g/depenses.png) · [Calendrier](docs/3g/calendrier.png)
- [Financements](docs/3g/credits.png) · [Épargne](docs/3g/epargne.png) · [Plus](docs/3g/plus.png) · [Atelier](docs/3g/atelier.png) · [Analyses](docs/3g/analyses.png) · [Intelligence](docs/3g/intelligence.png)
- [Réglages](docs/3g/settings.png) · [Importation](docs/3g/importation.png) · [Sauvegardes](docs/3g/sauvegardes.png) · [À propos](docs/3g/apropos.png)

## Limites d’essai

WebKit, Safari sur un Mac ou un iPad physique et le mode installé sur iPhone restent à vérifier. Les contrôles Chromium simulent les tailles d’écran et le texte agrandi. Le clavier virtuel, les encoches physiques et le défilement natif iOS restent à contrôler sur Apple. Les actions secondaires qui demandent un intitulé explicite gardent des capsules textuelles. Les analyses d’épargne utilisent le registre historique disponible.

## Fichiers et commits

- Présentation commune et navigation · `index.html`, `balance.css`, `balance.js`, `app.js`, `ui.js` et `experience.js`.
- Écrans · `atelier.js`, `continuite.js`, `financement.js`, `flux-ui.js`, `groupes.js`, `intelligence.js`, `lep-ui.js`, `operations.js`, `planification.js` et `revenus.js`.
- Cache et validation · `service-worker.js`, `tests/lep.test.mjs`, `tests/navigateur.mjs` et les captures dans `docs/3g/`.
- `385be77` · Parcours et synthèses.
- `02ca2b9` · Composants et affichage responsive.
- `759add3` · Tests des parcours, suppressions et horizons LEP.
- `1f67f97` · Calendrier avec texte agrandi.
- `00ed3d1` · État vide des comptes.

Le déploiement privé **3G / cache 21** est confirmé. La source technique Sites est `d7043d559ed55ce30471941e433f2c822d195ecc`, déploiement `appgdep_6b22721eed9c819187e1969bafa83c7d`. [Balance Bêta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site)
