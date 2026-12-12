# Balance Beta — Mission 3E

Étape autonome, issue de `43defab` sur `finance-beta`. Le commit qui ajoute ce rapport contient exclusivement les changements 3E.

## Audit et correction

Les rapports précédents, les mécanismes de prévision, les formulaires de transaction, les pages Comptes, Revenus et Dépenses, le stockage et la navigation ont servi de référence. L’audit a confirmé que la carte **Prochaines échéances** lisait uniquement les règles produites par `budgetOccurrences`. Le formulaire **Dépenses** écrivait dans `depensesDetail`, même pour une date future. Un rafraîchissement ne pouvait donc pas faire apparaître une règle inexistante. Le défaut s’explique par ce chemin de données. Le cache ne l’a pas reproduit à lui seul.

Une dépense future ouvre une règle préremplie. La même action peut être choisie explicitement. Lorsqu’un débit a réellement été constaté, le formulaire propose les échéances compatibles du compte. L’association enregistre le lien avec le débit et la prévision ne compte que l’opération réelle. Les anciennes lignes datées dans le futur restent visibles sans être converties automatiquement.

## Récurrences

Une seule liste `finance_echeances` reste la source du calendrier, de la prévision, des prochaines échéances, de la répartition du salaire et des alertes qui lisent ces prévisions. Les modèles anciens gardent leur comportement. Les champs optionnels ajoutent six fréquences, une grille de douze mois, les mois exclus chaque année, le jour souhaité, la fin éventuelle, la catégorie, l’icône, l’estimation et la quote-part. Le dernier jour réel du mois borne les 29, 30 et 31.

Une exclusion ponctuelle reste visible dans le calendrier et n’affecte plus les prévisions. Elle peut être rétablie. Un rapprochement bloque l’exclusion, de même qu’un débit non associé qui correspond exactement au compte, à la date, au montant et au libellé. Les autres candidats restent à vérifier manuellement. Les retards récents sont affichés dans les prochaines échéances. Le calendrier conserve les états débités et exclus.

Une régularisation peut modifier la date et le montant d’une occurrence. Une révision datée applique un montant aux échéances suivantes. La règle générale reste modifiable séparément. Changer la fréquence à partir d’une occurrence future n’est pas proposé par le bouton de révision de montant. Les changements de règle ne réécrivent jamais les transactions réelles et sont bloqués s’ils feraient disparaître une occurrence rapprochée.

## Avant et après

- Le dégradé exact de « Solde bancaire consolidé », sa bordure et ses couleurs de texte sont repris par des variables communes. Les différentes familles de cartes utilisent les mêmes tokens. Les champs et dialogues gardent leur surface de saisie.
- Comptes passe du tableau et du résumé répétés à des cartes individuelles. Référence, budget libre, minimum, année et contrôle du solde sont dans la fiche. Gestion financière rassemble les accès.
- Revenus possède une synthèse unique liée à l’objectif du Résumé. L’historique et son total sont dans les filtres. Dépenses a une synthèse du mois avec prévisions séparées, une répartition compacte et des filtres rapides. Le type historique `CB` est conservé. Une nature peut lui être attribuée séparément.
- Les sauvegardes 3D, l’identité PWA et IndexedDB sont préservés. Les captures synthétiques montrent les formats téléphone, tablette et ordinateur.

## Validation 3E

**16 tests de calcul** et **32 vérifications Chromium** ont réussi avant de commencer l’étape 3B. Couverture ajoutée : fréquences, plusieurs années, bissextile et jours courts, exclusions annuelles et ponctuelles, rétablissement, régularisation, modification des suivantes, quote-part et remplacement par le débit réel. Chromium a aussi vérifié le parcours Dépense → Règle, l’actualisation du calendrier et l’exclusion sur la projection. Tous les scénarios existants de restauration 3D, hors ligne et navigation passent.

Le déploiement est réservé à la version finale après la validation distincte de 3B. Les essais sont automatisés et fictifs. Aucun compte bancaire réel ni frais.
