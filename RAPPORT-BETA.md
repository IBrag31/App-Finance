# Finance+ Beta

La bêta privée est servie par ChatGPT Sites à l’adresse [Finance+ Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site/). Ouvrir le lien avec le compte ChatGPT propriétaire. [Finance+ stable](https://ibrag31.github.io/App-Finance/) reste à son adresse actuelle. Le contrôle HTTPS a confirmé la réponse 200 de la stable et l’écran de connexion de la bêta privée hors session.

La branche `finance-beta` dérive de `finance-v2` au commit `baf0821`. Le code déployé est issu de `a14fcd0`. L’origine de la bêta, son identifiant de manifeste, ses icônes PNG et son préfixe de cache sont distincts. La bêta utilise `finance-plus-beta` pour IndexedDB et le préfixe `finance-plus-beta:` pour ses éventuelles clés historiques dans localStorage. La démonstration a sa propre base IndexedDB et son propre préfixe. Aucun jeu de données stable n’est lu ou migré par la bêta.

## Installer et essayer

- **iPhone**. Ouvrir la bêta dans Safari, se connecter, puis choisir **Partager → Sur l’écran d’accueil → Ajouter**. Selon la version d’iOS, activer **Ouvrir comme app web** si l’option apparaît. Lancer l’icône Finance+ Beta et se reconnecter si Safari le demande.
- **Mac**. Sur macOS Sonoma ou version ultérieure, ouvrir la bêta dans Safari, se connecter, puis choisir **Fichier → Ajouter au Dock**. Lancer l’app ajoutée depuis le Dock.
- Dans la bêta, choisir **Ouvrir la démonstration**. Les exemples incluent deux comptes, des revenus, un crédit avec une mensualité rapprochée et une autre à rapprocher, des dépenses variables et une exception, une quote-part, des objectifs d’épargne, un découvert prévu et des fichiers d’import. Tester une simulation depuis le tableau de bord. Pour revenir au jeu initial, choisir **Réinitialiser la démonstration**. Le jeu remplacé reste récupérable via le point local de restauration de la démonstration.
- Pour essayer le hors ligne, laisser la bêta charger une première fois en ligne et ouvrir la démonstration. Désactiver ensuite le réseau et relancer par l’icône. L’authentification initiale du site privé nécessite une connexion.

## Vérifications

- **9 tests de calcul** réussis avec `node tests/prevision.test.mjs`.
- **13 vérifications Chromium** réussies, dont les 11 scénarios existants et l’ouverture de la démonstration hors ligne, sa réinitialisation, la préservation des clés de la stable et le retour à l’espace bêta personnel.
- **Déploiement HTTPS** confirmé par Sites. Accès propriétaire avec authentification ChatGPT.
- Le hors ligne et l’isolation ont été testés sur la version bêta en Chromium. L’installation et le relancement depuis l’icône sur iPhone et Mac restent à valider sur du matériel Apple.
- `main` est restée à `48b6303` et `finance-v2` à `baf0821`. Aucun compte bancaire réel connecté. Aucun achat ni abonnement supplémentaire engagé.
