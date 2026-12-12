# Balance Beta · Mission 3F.2

## Audit

La mission part de `4330aa1` sur `finance-beta`. Les rapports [3F](RAPPORT-MISSION-3F.md) et [3F.1](RAPPORT-MISSION-3F.1.md) ont servi de référence. Avant cette mission, le moteur affectait une échéance au compte renseigné dans la règle. Le caractère commun et la quote-part modifiaient l’analyse budgétaire, sans déplacer le débit. Lorsque le compte joint était absent et qu’une règle désignait un compte personnel, celui-ci supportait la charge dans les prévisions. Le code confirme cette cause possible à partir de la configuration décrite. Aucune base personnelle n’a été examinée.

Les mécanismes existants réutilisés sont les soldes de référence, le moteur de récurrences, les occurrences rapprochées, les crédits, les deux jambes d’un virement, le journal des mouvements, la répartition du salaire, les calendriers et le moteur de prévision. Il n’y a pas de second moteur de trésorerie.

## Comptabilisation et prévisions

| Indicateur | Montants retenus |
| --- | --- |
| Patrimoine et épargne personnels | Soldes des comptes personnels et espèces. Le compte joint et sa quote-part sont exclus du patrimoine et de l’objectif d’épargne. |
| Prévisions personnelles du Résumé | Comptes courants personnels. Les participations programmées diminuent la trésorerie à la date du débit. Les charges du compte joint affectent uniquement le compte réellement débité. |
| Objectif mensuel personnel | Dépenses courantes directement supportées et quotes-parts des lignes communes enregistrées, y compris si elles proviennent du compte joint ou d’un compte externe. Les participations internes et les dépenses exceptionnelles restent hors du plafond. |
| Compte joint | Solde de référence, crédits et débits affectés au compte, participations, échéances et crédits. La carte présente le minimum du mois, les charges restantes et les alertes. |
| Participations | Chaque mois ou ponctuellement, fonds réellement transférés ou attendus. La participation peut dépasser la quote-part et constituer une réserve. L’apport externe ne devient pas un revenu personnel. |

Une règle conserve son identifiant et sa configuration. Une affectation datée change le compte des occurrences concernées. Les opérations rapprochées restent sur le compte constaté. Le calendrier et le financement conservent leurs liens, les exceptions et les échéances. Le seuil d’alerte et le découvert autorisé du compte joint sont distincts. Un solde inconnu rend la projection indisponible.

## Mise en place

1. Dans **Comptes**, choisir **Ajouter un compte**, puis **Compte joint** comme propriété. Le type bancaire reste indépendant. Renseigner l’établissement, les participants et la répartition, et si possible le solde de référence daté. Un solde vide est accepté pour un compte joint.
2. Ouvrir la carte du compte joint. Choisir **Ajouter une règle** dans **Participations mensuelles**. Sélectionner un compte personnel suivi pour son propre apport, ou **Apport externe** pour un autre membre. Passer par **Occurrence** pour modifier le montant ou les dates, confirmer, constater ou exclure un mois. Une occurrence compatible peut reprendre un virement déjà présent. Les lignes importées restent rapprochables dans **Comptes → Virements**.
3. Choisir **Réaffecter des échéances** et cocher les charges du foyer. La date proposée est le lendemain. Pour une date passée ou le jour même, une confirmation explicite est requise. Une opération déjà rapprochée conserve son compte bancaire réel.
4. Si nécessaire, indiquer explicitement **Charge commune** et la quote-part dans la règle ou la transaction. **Reprendre la quote-part du foyer** remplit le pourcentage. Une dépense commune depuis un compte externe reste possible. Le caractère commun ne choisit pas le compte bancaire.

L’écran de configuration gère les deux participants du foyer. L’interface de réaffectation vise les échéances vers un compte joint. Une affectation au compte déjà constaté se corrige dans l’opération historique, en traitant son rapprochement. L’alerte du compte joint et sa synthèse sont mensuelles. Le modèle prend des dates distinctes de débit et de crédit, sans modéliser l’ordre des opérations intrajournalières. La correction d’une participation déjà rapprochée demande de traiter son rapprochement. Le total de la carte Charges du foyer présente les charges restantes de ce compte joint. Les dépenses communes depuis d’autres comptes figurent dans les historiques et le budget selon leur quote-part.

## Données et partage futur

Les anciennes lignes restent lisibles. Un compte sans propriété explicite est personnel par défaut. Aucune bascule ni affectation automatique ne s’applique aux données existantes. L’ajout de listes optionnelles ne nécessite pas de migration destructive d’IndexedDB. Le format chiffré v2 accepte les nouveaux champs et les anciens exports restent lisibles. La fusion évite les collisions d’identifiants et d’occurrences de participation. Les opérations de sauvegarde continuent d’utiliser les points de retour existants.

Le modèle local identifie le foyer, les participants, le propriétaire local et les opérations. Les nouvelles entités du foyer conservent des révisions et des dates. La projection d’un apport commun omet l’origine bancaire privée. Les exigences de séparation, d’authentification, d’autorisation et de reprise hors ligne sont dans [l’architecture de l’espace commun](ARCHITECTURE-ESPACE-COMMUN.md). Il n’existe aucun parcours de partage entre appareils dans cette mission.

## Validation

- Prévision et LEP. 18 tests de prévision et 6 tests LEP réussis.
- Chromium. 43 scénarios réussis, avec renouvellement du cache v10 → v11, conservation IndexedDB, hors-ligne, sauvegardes chiffrées, imports et isolation de la démonstration.
- Cas fictif de référence. Après 500 € de participation personnelle, 500 € d’apport externe et 900 € de charges, le compte personnel reste à 500 €, le joint à 300 € et la quote-part personnelle est de 450 €. La réserve de trésorerie n’est pas assimilée à une consommation. Le crédit externe est rapproché sans doublon.
- Captures fictives dans `balance-3f2-captures.zip`. Les fichiers `joint-*` montrent le tableau de bord aux formats iPhone, iPad et Mac, en clair et sombre. Aucun essai WebKit ni appareil Apple physique.

## Commits

1. `fd5d929` – Modèle local des foyers.
2. `99eb2c4` – Comptes joints et participants.
3. `3a79bd8` – Participations et journal de virements.
4. `4874ef6` – Réaffectation avec conservation des liens historiques.
5. `b10ee22` – Prévisions et périmètre du calendrier.
6. `a38d611` – Tableau de bord et actions du compte joint.
7. `cf1ff80` – Identités, sauvegardes et isolation future.
8. Le commit contenant ce rapport regroupe la validation, les finitions sur le rapprochement des apports, et le cache PWA.

Aucun frais, service de synchronisation ou compte bancaire réel. Publication limitée à `finance-beta`.
