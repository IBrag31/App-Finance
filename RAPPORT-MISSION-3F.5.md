# Balance Beta · Mission 3F.5

## Audit de Finance+

Références : `main` à `48b6303` en lecture seule et `finance-beta` à `430c92a`. Les rapports 3F.3 et 3F.4 ont guidé la continuité. Les six fichiers historiques ont été lus directement avec `git show`.

- `index.html` et `ui.js` présentaient les cartes comme des raccourcis vers des listes distinctes, avec retour et mois commun.
- `depenses.js` ouvrait un formulaire court, séparait les vues fixes, variables et CB, et donnait accès aux actions d’édition et de suppression depuis l’historique.
- `app.js` regroupait les dépenses par catégorie et tenait compte du mois historique. Le type CB servait aussi à représenter les imports Apple Pay à l’époque.
- `revenus.js` utilisait le mois budgétaire pour la synthèse. Balance garde la vue sur six mois.
- `styles.css` montrait une hiérarchie basée sur les tuiles, les listes et les fenêtres. La palette et les composants de Balance restent la référence graphique.
