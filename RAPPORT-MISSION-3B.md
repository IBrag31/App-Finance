# Balance Beta · Mission 3B

## Audit et périmètre

Les branches et les rapports disponibles, dont le rapport 3D, contenaient déjà les comptes d’épargne, les virements internes et l’historique des versements et retraits. Aucun moteur de calcul des intérêts du LEP n’a été retrouvé. La 3B réutilise le compte d’épargne et son journal, ainsi que l’habillage commun livré par la [mission 3E](RAPPORT-MISSION-3E.md) au commit `2325fa1`.

## Calcul et source officielle

Le moteur local `lep.js` calcule 24 quinzaines par an. Un versement effectué du 1er au 15 prend effet le 16. À partir du 16, il prend effet le premier du mois suivant. Pour un retrait, la date de valeur est le dernier jour du mois précédent du 1er au 15, puis le 15 à partir du 16. Le moteur applique le taux daté à chaque quinzaine, conserve la précision pendant l’accumulation et arrondit la capitalisation annuelle au centime. La simulation limite les versements à 10 000 € de capital, tout en permettant aux intérêts capitalisés de porter le solde au-delà. Les intérêts du LEP sont exonérés d’impôt sur le revenu et de prélèvements sociaux. [Service Public, Livret d’épargne populaire](https://www.service-public.gouv.fr/particuliers/vosdroits/F2367)

Le taux proposé au paramétrage est de 2,5 %. Sa date d’entrée en vigueur doit être confirmée. L’historique des taux est modifiable et la projection prolonge le dernier taux saisi à titre d’hypothèse.

## Avant et après

L’onglet Épargne affichait le livret, les espèces et l’historique. La carte du livret présente désormais son capital, le plafond, les intérêts crédités, les estimations de l’année et sur douze mois, et le capital projeté. Elle adopte le fond du solde bancaire consolidé, avec le capital en menthe et les intérêts en champagne. Depuis la fiche du livret, le simulateur compare les horizons de 1, 3 et 5 ans avec versement mensuel, taux, retraits exceptionnels et objectif.

Le crédit réel d’intérêts se saisit séparément. Il peut être rattaché à un crédit bancaire déjà présent ou enregistré comme mouvement effectif. Les estimations restent dans le moteur de calcul. Les virements du livret restent des mouvements internes.

## Données et limites

L’identifiant PWA et le stockage IndexedDB existant sont conservés. Les métadonnées facultatives du livret sont prises en charge dans les sauvegardes. Une opération historique connue au mois conserve cette précision. L’utilisateur peut compléter des dates de valeur vérifiées et le capital d’ouverture. Quand les données manquent, l’interface signale une approximation ou l’indisponibilité du calcul exact. Le parcours de crédit d’intérêts est conçu pour la capitalisation annuelle.

## Validation

| Commande ou scénario | Résultat |
| --- | --- |
| `node tests/lep.test.mjs` | 6 tests réussis, dont 1 000 € et 10 000 € à 2,5 %, dates de valeur, changements de taux, capitalisation, plafond, historique incomplet et simulation |
| `node tests/prevision.test.mjs` | 16 tests réussis pour le moteur de prévision, les récurrences, les exclusions, les rapprochements et les virements |
| `node tests/navigateur.mjs` en version bêta avec mise à jour depuis la 3E | 34 scénarios Chromium réussis, dont le hors-ligne, le renouvellement du service worker, les sauvegardes, la migration, les parcours LEP et l’affichage clair et sombre en trois formats |

Les captures `balance-lep.png`, `balance-simulateur-lep.png`, `balance-iphone.png`, `balance-ipad.png` et `balance-mac.png` accompagnent la livraison. Elles proviennent du jeu de données fictives. Les formats Apple ont été émulés sous Chromium. Aucun essai physique Apple ni WebKit n’a été réalisé.

La 3B est identifiée par le commit « Mission 3B : calculer et simuler les intérêts du LEP » qui contient ce rapport. Son identifiant exact figure dans le compte rendu de publication.
