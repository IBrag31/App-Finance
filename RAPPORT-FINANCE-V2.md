# Finance v2

Base auditée `48b6303e9e1b755112fe074dfad98629c78c7918` sur `main`. Les changements sont destinés à la branche `finance-v2`.

## Audit et modifications

| Point audité | Modification |
| --- | --- |
| Les données et réglages étaient écrits séparément dans localStorage. Une exception de chargement pouvait afficher des listes vides. | IndexedDB devient le stockage de référence. Au premier lancement sur la même origine et dans le même profil, un état complet est écrit en une transaction. Les clés et valeurs d’origine restent dans localStorage. La migration conserve les lignes identiques ainsi que les champs historiques. |
| Des identifiants reposaient sur l’horodatage et pouvaient entrer en collision. | Les identifiants existants valides et distincts sont conservés. Les lignes sans identifiant ou en collision et les nouvelles lignes reçoivent un UUID. |
| Deux onglets pouvaient écraser silencieusement le dernier état. | Chaque écriture contrôle la révision IndexedDB. Un état devenu obsolète bloque les modifications de la session et permet l’export chiffré de la copie en mémoire. |
| L’ancien import acceptait des valeurs partielles et confondait les lignes identiques. Des libellés étaient interpolés dans le HTML. | Validation intégrale avant confirmation, limite de taille, dates et montants contrôlés, affichage des libellés comme texte. Le réimport compare les occurrences dans le même compte et pour la même source. |
| La sauvegarde était un JSON lisible. La restauration remplaçait toutes les listes. | L’enveloppe v2 chiffre le contenu avec AES-256-GCM et dérive la clé à partir d’une phrase secrète via PBKDF2-SHA-256 (600 000 itérations). La restauration lit aussi l’ancien JSON, montre le nombre d’ajouts et de conflits, puis fusionne en une écriture. Les réglages et soldes de référence locaux priment. Les versions divergentes d’une opération sont conservées. |
| La réinitialisation effaçait tout le localStorage de l’origine. | La réinitialisation explicite ne concerne que l’état Finance. Avant une fusion ou une réinitialisation, l’état IndexedDB est conservé dans un point local récupérable depuis Réglages. |
| Le résumé ne présentait ni prévision ni échéancier. | Tableau de bord responsive inspiré d’Apple, avec comptes nommés, solde de référence daté, échéances ponctuelles ou mensuelles, et suggestions de dépenses récurrentes. Les parcours existants de budget, revenus, dépenses, épargne et atelier restent accessibles. |

Le solde de fin de mois part du solde de fin de journée saisi pour le compte. Il inclut les opérations datées et affectées au compte après ce solde de référence, ainsi que les prélèvements prévus. Une échéance au 31 est ramenée au dernier jour d’un mois plus court. Le rapprochement propose les débits du même compte, au même montant et à cinq jours près. Après confirmation, un débit rapproché compte une seule fois dans la prévision. Le lien peut être annulé. La détection des récurrences retient les dépenses de même compte, libellé normalisé et montant sur les trois derniers mois consécutifs du groupe.

## Import local et options gratuites

- **Raccourcis Apple.** Le format texte historique reste accepté par **Dépenses → Importer des opérations**. Dans Raccourcis, créer une ligne par paiement, réunir les lignes avec des sauts de ligne et enregistrer le texte dans Fichiers. La source Apple accepte les cinq champs séparés par des barres verticales, avec le commerçant ou le nom comme libellé. [Guide Raccourcis Apple](https://support.apple.com/guide/shortcuts/welcome/ios)
- **Fortuneo et Crédit Mutuel.** Chaque source peut être importée dans un compte local à partir d’un CSV UTF-8 normalisé. Mapper les colonnes d’un export disponible vers `date;libelle;montant`, avec un signe négatif pour un débit et positif pour un crédit. La disponibilité des formats et le nom des colonnes peuvent varier selon le compte. Les formats natifs des banques restent à valider sur des exemples anonymisés. [Aide Fortuneo](https://www.fortuneo.fr/faq) · [Aide Crédit Mutuel](https://www.creditmutuel.fr/fr/particuliers/faq.html)
- **Actual Budget.** Alternative libre pour un usage local, avec import CSV, QIF, OFX, QFX ou CAMT. Sa documentation décrit le mappage de colonnes et le rapprochement. L’import de fichiers évite de dépendre d’un agrégateur bancaire. [Documentation des imports](https://actualbudget.org/docs/transactions/importing/)
- **Firefly III.** Alternative libre à héberger soi-même. Son importateur est un composant séparé, avec davantage de configuration. L’utilisation gratuite du logiciel reste distincte d’éventuels coûts d’hébergement ou de services tiers. [Dépôt Firefly III](https://github.com/firefly-iii/firefly-iii) · [Dépôt de l’importateur](https://github.com/firefly-iii/data-importer)

Exemple Raccourcis, en données fictives

```text
03/02/2026 10:15|Paiement|Commerçant test|12,50 €|Carte test
```

Exemple CSV bancaire normalisé

```csv
date;libelle;montant
2026-02-02;Prélèvement test;-24,90
2026-02-03;"Remboursement; test";50,00
```

Le parcours livré fonctionne en local, sans abonnement ni identifiants bancaires. Pour transférer les données vers une autre origine, un autre navigateur ou un autre appareil, exporter une sauvegarde et l’importer depuis le nouvel emplacement. IndexedDB conserve les données localement et le chiffrement s’applique aux fichiers de sauvegarde. La phrase secrète doit être conservée pour déchiffrer un export.

## Vérifications

La suite `tests/navigateur.mjs` utilise Chromium et Node 22 ou supérieur. Elle crée un contexte de navigation isolé et injecte exclusivement des données fictives.

| Vérification | Résultat |
| --- | --- |
| Migration des catégories, objectifs, revenus, dépenses, épargne, espèces, données atelier et préférences. Identifiants historiques en collision et libellés avec balises. | Réussie |
| Rechargement depuis IndexedDB. Valeurs et identifiants stables, copie localStorage intacte. | Réussi |
| Chiffrement, déchiffrement, mauvaise phrase, fichier altéré, fusion répétée, conflits et point de restauration. | Réussis |
| Formats Apple et CSV normalisé, date invalide, montant invalide, colonne en trop, conservation des occurrences, aperçu et confirmation dans l’interface. | Réussis |
| Deux comptes, fin février, prévision avant et après rapprochement et détection de récurrences. | Réussis |
| Tableau de bord à 390 et 1280 pixels, rechargement hors ligne via le service worker. | Réussis |
| Révision concurrente. La modification concurrente reste en base et l’onglet obsolète est bloqué. | Réussi |

Pour reproduire, depuis le dépôt, dans des terminaux distincts.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
chromium --headless --remote-debugging-port=9331 --user-data-dir=/tmp/finance-v2-chromium about:blank
node tests/navigateur.mjs
```

Safari, un raccourci exécuté sur iPhone et les fichiers natifs de Fortuneo et Crédit Mutuel restent hors du périmètre des tests exécutés. Aucun compte réel, identifiant bancaire ni frais n’a été utilisé.
