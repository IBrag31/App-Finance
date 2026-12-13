# Balance Beta · Mission 3F.6

## Cause et reproduction

Finance+ sur `main` additionnait les dépenses fixes et variables permanentes indépendamment du mois. La 3F.5.1 reconnaissait leur nature et exposait l’historique sans date. La sélection mensuelle exigeait encore une période renvoyée par `financeExpensePeriod()`. Une référence sans jour ni mois était donc conservée dans IndexedDB et écartée des cartes par `balanceExpenseRows()`.

Le test Chromium démarre sur le code publié `574dc2c`, restaure quatre références fictives sans date, mois ni compte, puis observe quatre lignes stockées et trois cartes à 0 €. La mise à jour du service worker conserve ces mêmes lignes sur la même origine. Elle rétablit les cartes à 600 € fixes, 400 € variables et 1 000 € au total. Après reclassement de 100 €, les cartes affichent 500 €, 500 € et 1 000 €, y compris après rechargement.

## Budget et banque

- `budget.js` compose une sélection par mois à partir des dépenses réalisées, des références et des événements du moteur existant. Les cartes, listes, catégories et Objectifs partagent cette sélection. Les dépenses exceptionnelles restent exclues du plafond courant.
- La provenance Finance+ et la structure d’une ligne permettent de reconnaître une référence historique sans date, y compris dans une installation déjà restaurée. Un montant non daté d’origine inconnue reste consultable séparément. Aucune date, aucun compte ni aucun débit n’est ajouté automatiquement. Le budget actuel ne reconstitue pas les budgets non documentés des mois clos.
- La programmation lie l’identifiant de la référence à celui du paiement régulier. Le rapprochement existant lie le paiement enregistré à l’échéance. Le test vérifie qu’un montant de 40 € programmé puis réalisé ne gonfle ni le budget ni la répartition. Le budget libre prévisionnel retranche les sommes budgétées sans date de la trésorerie prévue des comptes courants personnels. La courbe bancaire utilise les mouvements datés.
- La répartition et le budget personnel utilisent la part configurée des dépenses communes. La banque utilise le montant intégral débité sur le compte concerné. Apple Pay reste un moyen de paiement consultable séparément.
- La reconnaissance sur lecture évite une réécriture des données déjà stockées. Le moteur conserve les identifiants, les dates et les liens existants. Les ajouts ou modifications passent par les écritures IndexedDB existantes.

## Mensualisations

Dans la fiche du paiement régulier, choisir la fréquence mensuelle, puis renseigner le début, le dernier prélèvement habituel et la régularisation dans les options supplémentaires. Le montant habituel est obligatoire. Le montant de régularisation peut rester vide ou être renseigné comme estimation, puis confirmé. Une mensualisation est bornée à son année. Les exclusions et modifications par paiement restent possibles.

- Eau fictive en 2027, du 10 février au 10 octobre, neuf paiements de 51 € (459 €), puis régularisation le 10 décembre.
- Taxe foncière fictive en 2027, du 15 janvier au 15 octobre, dix paiements, puis régularisation le 16 novembre. Le test utilise 50 € comme montant habituel synthétique.
- Une régularisation sans montant apparaît dans les calendriers avec « Montant à confirmer ». La prévision signale qu’elle est partielle. Lorsque le montant est renseigné, le moteur l’intègre au bon jour avec le compte et la part configurés. Les scénarios ne créent aucune règle chez l’utilisateur.

## Interface

Le Résumé commence par Objectifs, suivi de Patrimoine financier, Prochaines échéances, Prévisions financières et Balance Intelligence. Le masquage des montants se commande depuis Réglages. Le défilement garde sa hauteur naturelle, y compris avec du texte agrandi ou plusieurs échéances. Les comptes utilisent une grille commune de cartes compactes. Dépenses regroupe le budget et les six raccourcis dans une carte, puis affiche la répartition par catégorie en champagne.

## Validation

| Suite | Résultat |
| --- | --- |
| Prévisions et mouvements | 20 tests réussis, dont le budget sans date, les associations, les mensualisations et la régularisation |
| LEP | 6 tests réussis |
| Chromium | 54 scénarios réussis, dont restauration, IndexedDB, reclassement, historique synthétique de 156 dépenses, sauvegardes chiffrées, hors ligne, passage du cache v15 à v16, comptes joints et affichage clair/sombre |
| Formats simulés | iPhone 390 px, iPad 820 px et Mac 1 440 px |
| Vérifications statiques | `node --check` sur les scripts et `git diff --check` |

WebKit et un iPhone physique ne faisaient pas partie de cette validation. Sur un iPhone avec la bêta existante, ouvrir l’application en ligne, vérifier **Réglages** et **3F.6 / cache 16**, puis ouvrir **Dépenses** pour le mois courant. Les anciennes références reconnues doivent apparaître dans les cartes sans nouvelle restauration. Une référence dont la provenance a été perdue peut rester dans **Anciennes dépenses sans date**. Le diagnostic local des dépenses et la comparaison de sauvegardes restent accessibles dans Réglages.

### Captures synthétiques

- [Avant · cartes à zéro](docs/mission-3f6/3f6-avant-depenses-iphone.png)
- [Après · budget de 1 000 € et reclassement](docs/mission-3f6/3f6-apres-depenses-iphone.png)
- [Résumé au format iPhone](docs/mission-3f6/balance-resume-clair-iphone.png)
- [Grille des comptes](docs/mission-3f6/balance-comptes.png)

## Livraison

| Commit sur finance-beta | Contenu |
| --- | --- |
| `251e08c` | Références, programmation et rapprochement budgétaires |
| `9f7a9b9` | Mensualisations et régularisations annuelles |
| `9e07b28` | Résumé, Comptes, Dépenses et cache de la PWA |
| `300fa1e` | Reproduction sur v15 et vérification automatisée de la mise à jour |

Le déploiement privé existant a publié **3F.6 / cache 16** avec le commit d’hébergement `a3a6cafd1b10542c3c27b72ba873496f0240c391`. [Balance Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site)
