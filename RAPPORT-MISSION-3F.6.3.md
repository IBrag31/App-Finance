# Balance Beta · Mission 3F.6.3

## Diagnostic

Reproduction Chromium sur la version 3F.6.2 publiée au commit `9fd953d`, avec une dépense variable fictive de 1 € sans financement, programmation ni compte. Sur un onglet à jour, la confirmation supprime bien la ligne. Après un changement réel de révision dans IndexedDB, le clic confirme puis la ligne reste affichée. La transaction est annulée avec « Données modifiées dans une autre fenêtre ». L’ancien `financeStore.write()` modifiait déjà son cache interne avant cet abandon, alors que le tableau affiché conservait la dépense. Un rechargement relisait la ligne conservée sur disque.

Une dépense introuvable entraînait un simple retour `false` dans `supprimerDepense()`. Un lien avec un échéancier bloquait systématiquement la suppression. Les chemins Atelier et Épargne utilisaient parfois un indice issu d’une liste affichée. L’écriture d’épargne et d’objectif modifiait le tableau avant d’attendre la persistance. Ces comportements ont été repérés par lecture du code. La cause du symptôme sur l’appareil de l’utilisateur reste à confirmer.

## Correction

`operations.js` ouvre la confirmation de `depenses.js` en transmettant l’opération. `suppressions.js` résout son identifiant dans un instantané et vérifie qu’il correspond à une seule ligne. Les identifiants numériques et textuels sont comparés selon les conventions de Balance. Une ligne absente ou ambiguë fait l’objet d’un message.

La confirmation affiche le nom, les conséquences, Annuler et l’action explicite. Une case supplémentaire confirme les actions complexes. Le bouton Annuler reçoit le focus initial. Pendant l’écriture, les boutons sont désactivés et la fenêtre reste ouverte. Après validation IndexedDB, Balance recharge ses données et recalcule les écrans. En cas d’abandon, la fenêtre reste ouverte avec l’erreur et aucune réussite n’est annoncée.

La suppression passe par la transaction vérifiée de `financeStore.restore()`, qui compare l’état attendu et la révision, écrit le nouvel état en une fois et actualise son cache après validation. Les suppressions complexes créent un point réservé dans le magasin existant. Ce point est distinct du point de restauration des sauvegardes. Le bouton temporaire Annuler la suppression compare l’état courant à l’état après écriture. Sauvegardes → Annuler une suppression complexe permet aussi de rétablir le point tant qu’aucune autre écriture n’a eu lieu.

## Dépendances

- Dépenses et revenus enregistrés · l’échéance subsiste lorsqu’un paiement associé est supprimé. Les statuts et alertes sont recalculés. Les déclarations de reprise et les confirmations indépendantes restent enregistrées.
- Références et échéances · l’arrêt des futurs prélèvements conserve les paiements. Retirer la programmation conserve la référence. Supprimer la référence ordinaire avec sa programmation conserve les paiements et retire leurs associations. Les prévisions utilisent toujours les soldes de référence existants.
- Financements · la suppression du contrat dans Balance retire la règle et le rattachement au groupe. Les mouvements bancaires restent enregistrés et sont dissociés. La référence liée reste consultable dans l’historique sans continuer à alimenter le budget. La clôture et le remboursement anticipé conservent leurs actions distinctes. Supprimer un groupe conserve ses quatre contrats, paiements et échéanciers.
- Virements et compte commun · les deux jambes d’un virement non rapproché sont retirées ensemble. Les virements comportant des lignes bancaires liées sont protégés. La participation sans versement rattaché peut être supprimée. Les participations rattachées à un versement sont protégées et peuvent être terminées par date. L’exclusion d’une échéance du foyer conserve les autres participations.
- Épargne et espèces · les versements, retraits, objectifs indépendants et intérêts crédités se suppriment avec le flux commun. Un objectif utilisé par une règle est protégé. Les dates de valeur rattachées aux écritures supprimées sont retirées, les taux restent renseignés. Les espèces sont recalculées depuis l’historique continu en respectant les soldes constatés.
- Comptes et Atelier · un compte personnel vide et sans dépendance peut être supprimé. Les comptes protégés restent consultables. La suppression d’un appareil retire sa fiche et ses montants d’Atelier, sans effacer les mouvements bancaires. La suppression d’un de ces mouvements retire uniquement le lien de la fiche Atelier.

## Validation

- 44 tests Node réussis sur les prévisions, LEP, la mission 3F.6.2 et les suppressions.
- 62 scénarios Chromium réussis, dont les deux reproductions de référence, une dépense de 1 € en liste filtrée, une suppression depuis les résultats globaux, un identifiant introuvable, l’annulation de la confirmation, le double appui, la fermeture pendant l’écriture, un abandon réel de transaction et un conflit réel de révision.
- La dépense supprimée ne figure plus dans la sauvegarde chiffrée produite après l’opération ni dans la liste après rechargement. La mise à jour réelle du cache v18 vers v20 et le chargement hors ligne ont été vérifiés. Les formats 390, 820 et 1 440 px sont couverts par les contrôles Chromium. Syntaxe des scripts et `git diff --check` vérifiés.

[Confirmation sur données fictives, format iPhone](docs/3f63/suppression-iphone.png)

## Limites

WebKit, iPhone physique et fermeture forcée d’une PWA installée n’ont pas été testés. Les opérations protégées demandant une réaffectation utilisent les parcours de modification existants. Cette version ne crée pas de mécanisme d’archivage des comptes. Une restauration volontaire d’une sauvegarde antérieure peut réintroduire les opérations qu’elle contient.

## Commits

- `a67a0da` · corrections, confirmations et gestion des dépendances.
- `0b0d2aa` · reproductions et tests de persistance.
- `1f27152` · contraste de la confirmation et cache v20.

Déploiement privé confirmé en version **3F.6.3 / cache 20** depuis la source d’hébergement `bc9d2cb80d8ac5435507f89b35a40851d7c530ad`. Identifiant du déploiement `appgdep_6b2156aa7f4c819199a92f5a435bd03a`. [Balance Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site)
