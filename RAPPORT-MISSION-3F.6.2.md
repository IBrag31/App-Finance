# Balance Beta · Mission 3F.6.2

## Livraison

[Balance Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site) · 3F.6.2 · cache financeplus-beta-v18.
Publication Sites confirmée le 14 décembre 2026 à 10 h 32 UTC, version d’hébergement 17, déploiement `appgdep_6b1fc5b6572c8191b410b7a85573775e`. Accès existants conservés. Source statique `65cb91d213fd31b23a1ab8699a90f51ab4dc773e` dans le dépôt technique séparé de Sites. L’utilitaire de préparation Sites était absent, la synchronisation a utilisé Git et une archive du commit. Le seul ref publié dans IBrag31/App-Finance est finance-beta. Aucun changement de manifeste, d’origine ou de base IndexedDB.

## Audit initial

Départ sur ec45f04. Les rapports 3F.6 et 3F.6.1 décrivent les références sans date, le lien referenceBudgetId et les échéances identifiées par règle et date originale. Les rapports antérieurs sur les imports, la restauration et le foyer ont servi à repérer les traitements à conserver. Les règles de finance_echeances restent la source de budgetOccurrences, du rapprochement, des prévisions et du calendrier. Les confirmations et situations déclarées sont relues par budgetCreditConfirmed. Le formulaire de depenses.js et l’éditeur des anciens contrats ont été adaptés.

Dans financement.js, budgetInsights relevait dépassement du découvert autorisé, budget libre négatif, échéance passée et écart sur débit variable. renderFinanceIntelligence produisait des lignes sans action. planification.js choisissait une date parmi plusieurs horizons sans transmettre la projection. recurringFinance comparait compte, libellé normalisé et montant sur trois mois. Le Résumé de balance.js ne présentait qu’un compteur. Le plafond de dépenses utilise les lignes mensuelles d’operations.js et budget.js. app.js appelle renderFinancePlanner au rafraîchissement. Les cinq onglets et le défilement existants sont conservés dans index.html, styles.css et balance.css.

Dans foyer.js, financeJointAlerts comparait toutes les charges restantes aux seules participations attendues. Un solde déjà suffisant pouvait produire une alerte injustifiée. Cette comparaison est retirée. Les vérifications de solde, de participation passée et de compte manquant restent distinctes.

## Groupes et classement

groupes.js conserve dans finance_groupes un identifiant, le nom, l’icône locale, l’espace, la position, les identifiants ordonnés et les horodatages. Une réaffectation retire le membre de son ancien groupe dans la même écriture. Suppression et dissociation conservent les règles. Aucun groupe prédéfini. Le rendu utilise les contrats filtrés après calcul des indicateurs financiers. La part personnelle est calculée séparément en centimes.

La progression compare les sommes des capitaux. Pour 120 000 € initiaux et 80 000 € restants, le remboursement atteint 40 000 €, soit 33,33 %. Choix de prudence pour cette version, la progression est indisponible si les capitaux sont incomplets ou incohérents, les références futures, âgées de plus de 90 jours ou espacées de plus de 31 jours. Les références sont visibles. Les paiements restants ne remplacent jamais le capital.

Treize choix de classement avec les deux sens pour chaque notion de restant. Le tri initial utilise la prochaine fin active. Les inconnues sont placées après les valeurs connues. Le tri manuel propose poignées et boutons. L’ordre interne est celui des membres. finance_classement mémorise mode, ordre, périmètre, horizon et suggestions ignorées. Les groupes sont repliés à la réouverture.

## Contrats et budget libéré

Situation au propose la date civile locale à la création. L’édition conserve la référence précédente. Le formulaire distingue financement, situation, programmation et contrat. Les dates, le reste et la progression sont prévisualisés. Les paiements déclarés ne créent pas de mouvements historiques.

Le contrat accepte un début, une fin de différé, un premier remboursement, un tarif de différé assurance incluse et des paliers datés avec assurance additionnelle et commentaire. La mensualité principale sert après le différé en l’absence de paliers. Le taux nul n’active rien implicitement. La durée saisie couvre les mois du premier au dernier prélèvement, différé inclus. Les paliers utilisent le jour mensuel de la règle. Une période à zéro sans assurance et une période non renseignée ne produisent pas de débit. Seules les mensualités générées comptent pour la reprise. Les chevauchements sont refusés. Une modification qui retirerait une échéance payée est bloquée.

Les changements de coût et les fins individuelles alimentent la courbe en escalier sur un axe de dates. Une hausse réduit le budget libre. Les participations ne sont pas modifiées. Un calendrier tarifaire incomplet est écarté de la courbe de gain et signalé comme partiel.

## Intelligence locale

intelligence.js enrichit les alertes avec les sources des opérations, comptes et échéances. Le premier solde négatif est lu dans la chronologie de budgetForecast, indépendamment du découvert autorisé. Les flux réels depuis le solde de départ, virements, participations et prélèvements sont expliqués par journée. Un contrôle de solde sans ajustement est distingué du solde de départ. Le graphique indique zéro, la zone négative et le seuil configuré. La simulation injecte des flux temporaires dans financeProjection et n’écrit aucun mouvement.

Les fiches distinguent confirmation déclarative, rapprochement et correction. Les fins prévues dans les 90 jours sont informatives. Les dépenses ordinaires sont comparées au plafond selon leur part budgétaire. La détection mensuelle ignore les débits déjà rapprochés, les règles équivalentes et les suggestions ignorées. Le Résumé reprend deux accès directs. Les alertes sont reconstruites sur les données locales au rafraîchissement après sauvegarde. Aucun appel bancaire ou service d’IA.

## Conservation des données

Les deux listes facultatives sont lues à vide sur une ancienne installation. Aucune conversion initiale des contrats. L’écriture de création du premier groupe sur une base sans cette clé demande le point de restauration existant. Les modifications combinées utilisent une transaction du magasin existant avec contrôle de révision. Les sauvegardes chiffrées incluent les nouvelles clés. La fusion conserve le classement local et signale les conflits d’adhésion. Pas de réinitialisation demandée.

## Vérifications sur données fictives

- 23 tests de prévision, 6 tests LEP et 8 tests de mission réussis sous Node. Syntaxe des scripts et git diff --check vérifiés.
- 57 contrôles réussis dans tests/navigateur.mjs sous Chromium, dont mise à jour réelle du service worker depuis ec45f04, IndexedDB, hors ligne, restauration chiffrée, imports, dépenses sans date, régularisations, budget, foyer, virements, épargne, patrimoine, Atelier, recherche et navigation. Formats 390, 820 et 1 440 px, clair et sombre.
- Les quatre prêts fictifs ont conservé leur identifiant et leur échéancier lors du regroupement, du retrait et de la suppression. Budget inchangé. Tri et ordre interne relus après rechargement. Fiches ouvertes depuis Intelligence et Résumé, simulation sans débit, disparition de la mensualité confirmée et maintien du risque encore justifié.
- Compte commun avec 600 € de sorties et 200 € de participation. Depuis 500 €, fin à +100 € sans alerte si la participation arrive avant. Depuis 100 €, fin à −300 €. Depuis 500 € avec participation tardive, risque temporaire à −100 € puis fin à +100 €. Le scénario de 350 € aboutit à 230 €, 84,58 € et −85,42 €.
- [Carte de groupe](docs/3f62/credits.png) et [centre d’alertes](docs/3f62/intelligence.png). Données entièrement fictives.

## Limites

WebKit, iPhone physique, clavier iOS et glisser-déposer tactile natif non vérifiés. Les boutons de déplacement restent disponibles. Les tests de persistance utilisent le rechargement Chromium, sans arrêt complet d’un appareil. Les tests automatisés portent sur le code local déployé. La confirmation en production est celle du service Sites. Aucune donnée utilisateur de production consultée.

Le tarif principal doit rester positif dans le formulaire historique. Les mois sans débit se définissent dans les paliers ou le différé. Les périodes suivent une fréquence mensuelle unique. La progression du capital n’est pas une estimation actuarielle. Les simulations supposent un flux aujourd’hui et les soldes sont journaliers. Les suggestions sont limitées aux montants identiques et le retour depuis une fiche secondaire peut nécessiter de repasser par Intelligence. Toutes les combinaisons de navigation et de données anciennes n’ont pas été testées.

## Commits GitHub de réalisation

- c0eadd2 · groupes, stockage et associations
- 416fcc6 · différés, paliers et reprise
- 6b757f9 · cartes, tris et évolution
- defd5ed · alertes et chronologie
- 0bcde49 · protection des paiements et restauration
- 6382d77 · contrats incomplets et simulations
- bd4f465 · contrôles de solde et explications
- ab02ec0 · tests et captures
