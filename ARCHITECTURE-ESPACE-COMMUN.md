# Fondations locales de l’espace commun

Le compte conserve son identifiant bancaire local. Le foyer, son propriétaire et les participants ont des identifiants distincts. L’identifiant personnel est dérivé de l’identifiant local du propriétaire lorsqu’un foyer est créé. Les anciennes écritures sont conservées dans leurs listes. Les nouvelles règles de participation ont leur identifiant, leurs dates d’émission et de modification, une révision et un auteur local. L’instance d’une règle possède une clé déterministe indépendante du compte de débit. Les deux mouvements d’une participation réalisée référencent le même virement. Une affectation datée ne modifie pas l’identité de l’échéance.

La fonction de présentation des participations communes énumère uniquement les champs utilisés côté foyer. Elle ne contient ni le compte source ni les références du débit importé. Le journal complet reste requis localement pour les soldes et les rapprochements. La sauvegarde chiffrée v2 reste une sauvegarde personnelle locale et contient les ensembles nécessaires à la restauration intégrale. Elle ne doit pas servir de document à partager.

## Exigences avant toute synchronisation

Une future synchronisation devra vérifier l’identité des utilisateurs et l’appartenance au foyer sur chaque lecture et écriture, côté service. L’invitation, la révocation et les rôles devront être vérifiables. Un identifiant local ou un bouton d’interface ne peut pas faire office de preuve d’identité. Les deux périmètres devront être isolés côté stockage et accès, y compris les index, journaux, exports et sauvegardes. Une projection commune explicitement autorisée transmettra les apports et charges du foyer sans exposer salaires, comptes personnels, retraits d’épargne ou autres opérations privées.

Prévoir ensuite des mutations idempotentes, un contrôle de révision par enregistrement, des conflits explicites et une reprise hors ligne. Les métadonnées locales ne suffisent pas comme journal d’audit de sécurité. Aucune invitation, authentification distante ou transmission de données n’est active dans cette version.
