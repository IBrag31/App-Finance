# Balance Beta · Mission 3F.6.1

## Audit et correction des dates

Le rapport 3F.6 et les modules Dépenses, opérations, planification, crédits, prévisions, flux et comptes communs ont servi de point de départ. Le budget 3F.6 reconnaissait déjà les références Finance+ sans date. La fiche de la dépense lisait uniquement `financeDate(row)`, alors que la date programmée appartenait à la règle `finance_echeances` associée par `referenceBudgetId`. Le formulaire masquait aussi le champ de date historique pour une référence, sans présenter les champs de programmation à sa place.

La fiche utilise désormais la règle liée pour afficher le premier prélèvement, le prochain paiement, la fréquence et la fin. La date de paiement enregistré reste celle de l’opération. Le scénario Chromium programme une référence fictive, vérifie la date dans la fiche et le calendrier, déplace le premier prélèvement sur la même règle, puis relit la programmation arrêtée dans IndexedDB.

## Dépenses

- L’ajout et la modification utilisent le même formulaire. Fixe et Variable restent indépendants du caractère commun, exceptionnel et régulier. Le moyen de paiement est facultatif. Une ancienne valeur personnalisée reste sélectionnable et Apple Pay déclaré manuellement conserve une provenance distincte des imports.
- Programmer un paiement enregistre la dépense et la règle dans une seule écriture. L’arrêt préserve la référence et les paiements historiques. Les fréquences et la mensualisation annuelle avec régularisation passent par le moteur existant. Les options historiques, dont les mois exclus et les estimations, restent disponibles.
- La carte Dépenses regroupe le total, la part commune, une barre Fixes/Variables avec segment distinct pour les dépenses à classer, le suivi des paiements et quatre raccourcis. Les références sans date sont signalées séparément des sommes programmées. Le bouton Calendrier ouvre la période concernée. La confirmation d’enregistrement s’efface automatiquement.
- Un changement qui déplacerait un paiement associé est bloqué avec un message. La suppression d’une dépense qui porte un historique de prélèvements est protégée. L’arrêt conserve cet historique.

## Financements

La rubrique réutilise `finance_echeances` et le rapprochement existant. Le lien avec une dépense repose sur `referenceBudgetId`. Les renseignements facultatifs du contrat restent dans la règle. Un ancien financement reste consultable avec ses données d’origine. La reprise et les informations contractuelles peuvent être renseignées par modification. Aucun traitement ne réécrit les anciens contrats lors du chargement.

- Le nombre contractuel de mensualités sert de dénominateur même si une mensualité est exclue. Les mensualités liées à un débit, déclarées payées à la reprise ou confirmées ensuite sont dédupliquées par leur date d’origine et leur règle. Les échéances passées sans confirmation restent à vérifier.
- Une confirmation déclarative ne modifie aucun solde réel. Un rapprochement ultérieur avec la même échéance apporte le mouvement bancaire sans ajouter une mensualité payée. Une clôture explicite arrête les sorties prévues et conserve l’échéancier.
- La date de fin calculée utilise le calendrier civil et rabat les jours 29 à 31 sur la fin d’un mois court. Une date contractuelle renseignée qui contredit le nombre de mensualités est signalée. Un report de la dernière mensualité se renseigne dans l’échéancier. Il déplace la fin effective.
- Le capital restant dû reste distinct du total des paiements ouverts. Il est affiché avec sa date de référence lorsqu’il est connu. Les données facultatives du contrat ne servent à aucune reconstitution automatique du capital.
- Le graphique du Budget libéré utilise le lendemain de chaque fin effective. Il montre la part personnelle ou les montants complets, selon le périmètre. Il utilise un axe temporel et des horizons de 12 mois, 24 mois, 5 ans et tous. Le gain annuel est une projection en année pleine. Il ne modifie ni les participations au compte commun ni les revenus enregistrés.
- Les accès passent par Plus, Comptes, le calendrier des prélèvements et la recherche locale. Une référence liée et sa règle ne sont pas présentées deux fois dans la recherche. Les contrats clos ou entièrement confirmés restent dans Financements terminés.

## Vérifications financières

| Scénario fictif | Résultat |
| --- | --- |
| Références historiques 600 € fixes et 400 € variables | Budget de 1 000 € sans mouvement bancaire fictif |
| Reprise de 6 mensualités sur 24 à 50,31 € | 25 %, 18 restantes et 905,58 € |
| Septième mensualité confirmée puis rapprochée | 7 sur 24, 29,17 %, 17 restantes et 855,27 €. Un seul débit après rapprochement |
| Budget libéré par 50,31 €, 152 € et 50,31 € | 50,31 €, 202,31 €, puis 252,62 € par mois. Équivalent annuel de 3 031,44 € |
| Financement commun à 750 €, part de 50 % | 375 € pour le budget personnel, 750 € pour le foyer |
| Dernière échéance reportée et remboursement anticipé déclaré | Fin effective déplacée, puis arrêt des flux prévus après clôture confirmée |
| Eau et taxe foncière | Neuf mensualités d’eau pour 459 €, dix mensualités de taxe, régularisations aux dates prévues sans montant inventé |

## Tests et captures

- 23 tests de prévision, budget et mouvements. 6 tests LEP.
- 52 scénarios Chromium réussis, avec contrôle de la mise à jour v16 vers v17, de la conservation IndexedDB, du fonctionnement hors ligne, des sauvegardes chiffrées, de la reprise du financement, des imports et de la navigation.
- Contrôles d’affichage clair et sombre aux formats iPhone 390 px, iPad 820 px et ordinateur 1 440 px.
- Vérification syntaxique des scripts et `git diff --check`.

[Carte Dépenses](docs/mission-3f61/3f61-depenses-iphone.png) · [Centre Financements](docs/mission-3f61/3f61-credits-iphone.png) · [Budget libéré](docs/mission-3f61/3f61-budget-libere-iphone.png)

## Limites

WebKit et le mode installé sur un iPhone physique restent à vérifier. Les mensualités reprises ou confirmées représentent des déclarations locales. Le débit réel d’un remboursement anticipé peut être enregistré séparément dans Dépenses. La date de fin contractuelle doit correspondre au calendrier mensuel ou être représentée par un report explicite. Les remboursements de capital, intérêts et assurance ne sont pas recalculés à partir d’informations partielles.

## Commits et version

- `a15bc9a` · Dépenses, programmation et financements.
- `2f05e06` · Cartes et graphique.
- `5350117` · Scénarios de test.
- `43f95c6` · Modes de paiement, contraste et sauvegarde des données de financement.
- `e08ce92` · Lecture de l’enveloppe chiffrée dans le test Chromium.

La bêta utilise le cache **financeplus-beta-v17**. Le stockage IndexedDB, le chiffrement des sauvegardes et l’identité PWA conservent leurs identifiants. [Balance Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site)

Déploiement privé confirmé en version **3F.6.1 / cache 17**. Source d’hébergement `3969ff9d0da68f48354332d5c353237f40afdb74`. Déploiement `appgdep_6b1ed042e6cc819185cef35adaf60eba`.
