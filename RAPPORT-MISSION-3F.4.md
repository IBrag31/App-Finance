# Balance Beta · Mission 3F.4

## Audit initial

Base `b46cf29`. Les rapports 3F.2 et 3F.3 décrivent la séparation bancaire, les filtres et les parcours de restauration. La branche historique a été lue avec `git show origin/main:app.js` et `git show origin/main:depenses.js`, sans modification. Finance+ filtrait les anciennes dépenses par `mois`. Le formulaire renseignait séparément la date et le mois. L’export contenait revenus, dépenses, épargne, espèces, Atelier, catégories, objectifs et thème. Les dépenses historiques peuvent avoir un mois, une date française horodatée, un identifiant numérique ou aucune affectation bancaire.

Dans la 3F.3, un périmètre bancaire écartait les dépenses sans compte, la date de débit prenait le pas sur le mois historique, et le périmètre et les filtres restaient actifs après une consultation ciblée. Le symptôme « Variables 0 € » se reproduit sur des données synthétiques conservées en base lorsqu’on consulte les débits bancaires au lieu du budget personnel. La cause exacte dans la base personnelle reste inconnue. Aucune sauvegarde personnelle n’a été examinée.
