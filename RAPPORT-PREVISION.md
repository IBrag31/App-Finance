# Moteur de prévision Finance+ 2.0

## Calculs et usage

Le tableau de bord calcule chaque compte depuis son solde bancaire de fin de journée. Les montants sont calculés en centimes. Le **solde réel** ajoute les opérations datées jusqu’à aujourd’hui ou jusqu’à la fin du mois affiché si elle est passée. Le **solde prévisionnel** ajoute les opérations saisies à venir et les échéances encore ouvertes. Le **budget libre** applique la quote-part personnelle aux dépenses et déduit les réserves d’épargne planifiées. Un remboursement espéré d’une dépense commune n’entre dans le solde bancaire qu’une fois saisi comme revenu.

Une règle **Salaire** délimite les cycles. La date d’encaissement rapprochée prime sur la date prévue. Le cycle se termine la veille du versement suivant. Le tableau de bord affiche les projections de fin de cycle, de fin de mois et de fin d’année. Le risque de découvert est calculé par compte sur les soldes de fin de journée. Un scénario de dépense exceptionnelle modifie les projections de la session et disparaît au rechargement.

Le calendrier accepte les salaires, autres revenus, dépenses fixes, variables, courantes ou exceptionnelles, crédits et réserves d’épargne. Saisir une date de fin pour un crédit. Lier une réserve à un objectif d’épargne pour limiter les versements prévus au montant encore nécessaire, d’après la progression enregistrée. Les réserves plafonnées affectent la projection, sans modifier l’objectif lui-même.

Pour une dépense variable, activer l’estimation par historique. Le moteur prend la médiane des montants mensuels du même mois sur les trois occurrences les plus récentes. À défaut, il utilise les six derniers mois disponibles, puis le montant de référence. Le rapprochement explicite et le nom du mouvement servent à identifier l’historique du compte. **Cette échéance** permet de déplacer ou de confirmer un montant ponctuellement. Le lien avec une opération réelle reste associé à la date d’origine de cette occurrence. Dès que l’opération rapprochée entre dans l’horizon, elle remplace le montant prévu.

## Home Assistant et sauvegardes

Pour une échéance variable, **Importer EDF Tempo** accepte un fichier JSON UTF-8 exporté localement depuis une automatisation Home Assistant. La date doit correspondre à l’échéance affichée et le montant est en euros. L’estimation reste disponible hors ligne et peut être confirmée ou corrigée dans Finance+.

```json
{"version":1,"date":"2026-12-15","montant":87.42}
```

Finance+ lit le fichier choisi dans le navigateur. La création de ce fichier dépend des capteurs et de la configuration Home Assistant. Aucun appel réseau, serveur Home Assistant ni API payante n’est requis par Finance+.

Les nouvelles données d’échéance sont des champs optionnels dans le stockage IndexedDB existant. Les règles historiques sont reconnues comme des dépenses fixes. Les anciennes dépenses communes conservent une quote-part personnelle de 50 % par défaut. Les sauvegardes chiffrées v2 incluent les nouvelles règles et exceptions, et peuvent être enregistrées dans iCloud Drive puis choisies dans Finance+ pour une restauration. Une simulation reste en mémoire uniquement.

## Tests automatisés

- `node tests/prevision.test.mjs` couvre les soldes, les cycles, le rapprochement des revenus et des débits, les estimations saisonnières, les exceptions, la quote-part, l’épargne, les crédits, le découvert, la simulation et les formats de données.
- `node tests/navigateur.mjs` couvre la migration, IndexedDB, le chiffrement et la fusion, l’import, le tableau de bord, les exceptions, la simulation, le hors ligne et les révisions concurrentes. Les commandes de démarrage de Chromium et du serveur local figurent dans [le rapport v2](RAPPORT-FINANCE-V2.md). La variable `FINANCE_URL` permet de viser un autre port local.

Les vérifications reposent sur des données synthétiques. Les parcours iCloud Drive sur un appareil Apple et l’export par une instance Home Assistant restent à valider sur ces environnements.
