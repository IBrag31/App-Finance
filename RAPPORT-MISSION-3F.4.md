# Balance Beta · Mission 3F.4

## Audit initial

Base `b46cf29`. Les rapports 3F.2 et 3F.3 décrivent la séparation bancaire, les filtres et les parcours de restauration. La branche historique a été lue avec `git show origin/main:app.js` et `git show origin/main:depenses.js`, sans modification. Finance+ filtrait les anciennes dépenses par `mois`. Le formulaire renseignait séparément la date et le mois. L’export contenait revenus, dépenses, épargne, espèces, Atelier, catégories, objectifs et thème. Les dépenses historiques peuvent avoir un mois, une date française horodatée, un identifiant numérique ou aucune affectation bancaire.

Dans la 3F.3, un périmètre bancaire écartait les dépenses sans compte, la date de débit prenait le pas sur le mois historique, et le périmètre et les filtres restaient actifs après une consultation ciblée. Le symptôme « Variables 0 € » se reproduit sur des données synthétiques conservées en base lorsqu’on consulte les débits bancaires au lieu du budget personnel. La cause exacte dans la base personnelle reste inconnue. Aucune sauvegarde personnelle n’a été examinée.

## Correction des historiques

Le budget personnel donne accès aux dépenses sans compte. Les périmètres Débits personnels et Débits du compte joint restent réservés aux mouvements de leurs comptes. Un filtre vide indique qu’une sélection peut masquer les données et propose de revenir à toutes les opérations. Le sélecteur permet d’aller directement à un mois ancien et le mois historique valide prime sur la date de débit pour l’affichage budgétaire. La date bancaire garde son rôle dans le moteur. Les dépenses historiques sans date précise restent consultables sans date fabriquée. Les charges fixes sans mois restent des références, et les charges fixes qui portent un mois gardent ce rattachement. Les types explicites fixe, variable et CB sont préservés lors d’une restauration. Les cartes sans nature restent à classer.

## Vérification et récupération

Dans **Plus → Sauvegardes → Vérifier mes données**, choisir le JSON Finance+ ou la sauvegarde Balance chiffrée, puis éventuellement un mois. Le bilan rapproche les identifiants connus puis les contenus, avec consommation des correspondances à l’unité. Une ressemblance sans preuve d’identité reste ambiguë. Le rapport indique notamment si une dépense figure dans une autre période, reste sans compte ou correspond à un paiement prévu. Les écritures présentes seulement dans la base locale ne sont pas automatiquement assimilées à de nouvelles écritures datées.

La récupération présente les lignes sélectionnables, laisse les choix individuels décochés et demande une confirmation. Les lignes ambiguës restent à vérifier individuellement. Les scalaires sont comparés mais ne sont pas écrasés par la récupération. Les opérations bancaires liées à une échéance, à un virement ou à un crédit d’intérêt sont exclues de ce parcours. Les lignes bancaires récupérées restent sans compte, ce qui évite d’ajouter des mouvements à un solde existant. Une affectation ultérieure, lorsqu’une date de débit est disponible, affiche l’effet sur le solde avant confirmation. La récupération utilise la transaction IndexedDB existante qui vérifie la révision, enregistre un point de retour et relit les valeurs. Elle protège les nouvelles opérations et le fichier reste dans le navigateur.

## Parcours

- **Nouvelle dépense** propose montant, intitulé, nature, compte, catégorie, date et statut. Les parts du foyer sont proposées sans rendre la dépense commune automatiquement. Une date future propose Paiement prévu. Le calendrier ou la fiche sont accessibles après enregistrement. Une dépense payée avec répétition génère sa transaction et démarre la règle le mois suivant.
- **Dépenses récurrentes** présente les règles indépendamment du mois. La fiche donne la prochaine échéance, la modification ponctuelle, l’exclusion, le rétablissement, le montant des prochaines occurrences, les paiements rapprochés et l’arrêt à une date choisie. L’arrêt ne supprime pas la règle ni les écritures. Les fréquences personnalisées restent disponibles dans le formulaire d’échéance avancé. Le registre historique d’une règle affiche les opérations qui lui ont été associées.
- **Revenus** conserve la synthèse sur six mois. Le formulaire distingue revenu reçu et prévu et conserve le mois budgétaire dans les options. Les échéances de revenu restent accessibles depuis le calendrier. Les actions de recherche utilisent les fiches et le retour retrouve la requête.
- Les commandes, champs de date et boutons champagne réutilisent la palette Balance. Le renouvellement du cache ne modifie ni l’identité PWA ni le schéma IndexedDB.

## Validation

- 18 tests de prévision et 6 tests du LEP passent.
- La suite Chromium a réussi 48 scénarios et couvre la restauration synthétique de 156 écritures sur six mois de 2024 à 2026. Les vérifications comparent les nombres et totaux mensuels, montrent les Variables et CB sans compte, distinguent une modification d’une ligne potentiellement manquante, signalent une ambiguïté et confirment la récupération sélective après rechargement. Le total de 157 à la fin de l’essai inclut une nouvelle dépense locale préservée. Aucun écart mensuel n’a été observé pour les 156 écritures de départ.
- La validation inclut les exclusions, la non-régression des imports, des sauvegardes chiffrées, du hors-ligne et le renouvellement du cache v12 vers v13. Les captures exclusivement synthétiques sont dans `balance-3f4-captures.zip`.
- Les formats iPhone, iPad et Mac ont été émulés sous Chromium. WebKit, le clavier natif et la PWA installée sur un iPhone physique n’ont pas été essayés.

## Commits

1. `d82180d` – Audit historique.
2. `31cc0a5` – Visibilité des transactions.
3. `7e7f388` – Diagnostic en lecture seule.
4. `ca1354d` – Récupération sélectionnée.
5. `a2e3d1f` – Nouvelle dépense.
6. `b05a3ee` – Modification et aperçu des soldes.
7. `4981c02` – Registre des récurrences.
8. `de005ce` – Revenus.
9. `0b35afe` – Recherche et retour.
10. `3114ac6` – Harmonisation.
11. Le commit contenant ce rapport regroupe les tests, les ajustements de validation et le renouvellement PWA.

Aucune modification de `main` ni de `finance-v2`. Aucun frais, banque connectée ni données personnelles utilisés.
