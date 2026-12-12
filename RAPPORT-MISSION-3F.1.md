# Balance Beta · Mission 3F.1

## Audit

La mission part de `371effb` sur `finance-beta`. Le [rapport 3F](RAPPORT-MISSION-3F.md) a servi de référence. Les objectifs étaient disposés en colonnes dès que leur largeur le permettait. Chaque piste occupait alors sa colonne, ce qui expliquait sa largeur réduite dans la carte. Les commandes des calendriers partageaient une barre à retour à la ligne. Les alertes bancaires et plusieurs historiques affichaient directement les dates ISO. L’épargne distribuait ses informations entre plusieurs listes, cartes et boutons.

## Identité et ergonomie

- Le fond clair est maintenant `#DDF2E6`. Le fond sombre `#062F29` et le dégradé émeraude de Patrimoine financier sont conservés.
- Les cartes utilisent une taille de titre commune, des commandes d’au moins 44 px, des bordures translucides et les couleurs existantes. Les commandes à largeur égale utilisent la même grille dans les calendriers et Épargne.
- Le sélecteur commun des objectifs et des deux calendriers centre la période entre deux flèches de même taille. Aujourd’hui et Calendrier sont regroupés sous les jours du calendrier hebdomadaire. Le calendrier mensuel conserve sa commande Aujourd’hui séparée.
- Le titre Objectifs porte une icône de progression. Le crayon est à droite, les trois pistes champagne occupent toute la largeur, et la valeur affichée peut dépasser 100 %. La tirelire SVG remplace le diamant dans l’onglet, la navigation et les cartes.
- Les dates civiles affichées utilisent `fr-FR` et UTC. Exemple dans Comptes et Intelligence, « Risque de découvert le 15 décembre 2026 ». Les mois de titre commencent par une majuscule. Les dates de stockage, de calcul, d’import et d’export restent ISO. Le format monétaire existant reste commun.

## Épargne

1. **Épargne totale** additionne les soldes bancaires réels et les espèces. La répartition s’affiche en champagne et menthe et disparaît lorsque les montants sont masqués.
2. **Épargne bancaire** expose capital et taux. Versement, Retrait et Historique partagent une rangée. Le simulateur est visible et la configuration du taux, du capital d’ouverture, des dates de valeur et des crédits d’intérêts est regroupée. Le registre historique reste accessible.
3. **Objectif d’épargne** réutilise le même paramètre et le même calcul que le Résumé. Les objectifs individuels se trouvent dans une rubrique dédiée sous l’objectif global.
4. **Espèces** réunit le montant, les trois actions principales, la correction du solde, les motifs et l’historique.

### Intérêts acquis depuis janvier

Sur une base fictive, l’ancienne vue rendait le montant indisponible lorsque son capital de référence ne couvrait pas le début de l’année. Avec une couverture partielle des taux, l’accumulateur par quinzaine peut aussi fournir une somme partielle inadaptée à un montant acquis depuis janvier. La vue indique désormais « Historique à compléter » avec la cause détectée et un accès aux paramètres. Elle vérifie le capital d’ouverture ou un solde antérieur à l’année, la couverture des taux, la référence et les mouvements signalés comme incertains. Avant la première quinzaine terminée, un état distinct s’affiche. Les projections restent identifiées séparément.

Aucune donnée bancaire personnelle n’a été examinée. L’application peut détecter une couverture insuffisante dans ses données. Elle ne peut pas identifier une opération bancaire qui ne lui a jamais été communiquée. Un taux de 2,5 % déjà enregistré conserve sa valeur et sa date. Le calcul du moteur et les écritures bancaires existantes sont conservés.

## Validation et captures

- Les suites de prévision et de calcul LEP ont réussi 22 tests.
- La suite Chromium a réussi 36 scénarios et couvre les sauvegardes, migrations, imports, récurrences, montants masqués, crédits, virements, objectifs et données après rechargement. Les nouveaux contrôles portent sur le format français en fuseau américain, l’état de l’historique LEP, la valeur au-delà de 100 %, les soldes en espèces et les dimensions des composants.
- La mise à jour du service worker de la version 9 vers la version 10 vérifie la persistance d’IndexedDB et le démarrage hors ligne.
- Résolutions Chromium de 390 × 844, 820 × 1180 et 1440 × 1000 avec thèmes clair et sombre. Les captures dans `balance-3f1-captures.zip` proviennent uniquement de données fictives. Les fichiers `avant-*` montrent la 3F. WebKit et un appareil Apple physique n’ont pas été utilisés.

## Commits

1. `5b345ca` – Identité graphique et composants communs.
2. `6b4a9f5` – Objectifs et navigation des calendriers.
3. `0ef6139` – Dates françaises.
4. `349b5d1` – Harmonisation de l’épargne et explications LEP.
5. Le commit contenant ce rapport regroupe les tests, les ajustements de validation et le renouvellement du cache.

Le périmètre GitHub est limité à `finance-beta`. Aucun compte réel, frais ni abonnement.
