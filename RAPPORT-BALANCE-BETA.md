# Balance Beta — identité et expérience

Le déploiement privé conserve l’adresse [Balance Beta](https://finance-plus-beta-ibrag31.enjoyableclove32.chatgpt.site/) et le même projet Sites. L’adresse de Finance+ stable et ses branches de publication sont séparées.

## Identité et données

Les PNG officiels en 180, 192 et 512 pixels ainsi que le favicon SVG proviennent directement de `Balance-assets.zip`. Les fichiers utilisés conservent leurs octets d’origine. Le manifeste garde l’identifiant `./finance-plus-beta`, la page de démarrage `./index.html` et le périmètre `./`. L’origine, les bases IndexedDB et les préfixes localStorage de la bêta personnelle et de démonstration sont conservés. Le service worker renouvelle uniquement les caches bêta. Les sauvegardes chiffrées, les imports, l’épargne, les dépenses communes, les financements et l’atelier conservent leur fonctionnement.

## Parcours

- **Résumé** présente le solde réel consolidé et la prévision du ou des comptes sélectionnés. Les références datées après aujourd’hui sont exclues de ce calcul et signalées. Le graphique échantillonne le moteur existant sur 30, 60 ou 90 jours avec lecture par clic ou curseur clavier. Le masquage s’applique à l’affichage des montants et retire le graphique de l’écran jusqu’à sa désactivation.
- **Calendrier** groupe par date les échéances et opérations enregistrées du mois. La sélection du compte est commune au Résumé et au Calendrier. Les actions de modification et de rapprochement sont accessibles par bouton.
- **Comptes**, **Épargne** et **Plus** sont accessibles depuis une barre flottante sur iPhone et une barre latérale aux largeurs iPad et Mac. Le format Mac présente aussi un tableau détaillé par compte. `Alt+1` à `Alt+5` changent de vue, `Alt+N` ouvre l’ajout rapide. Le navigateur peut réserver certains raccourcis. Le retour haptique est facultatif et utilise l’API de vibration du navigateur quand elle existe.
- Les cartes Revenus, Dépenses, Épargne et Atelier ouvrent les parcours existants. La simulation, les alertes Balance Intelligence, les objectifs d’épargne et les exemples fictifs restent accessibles. Le moteur de calcul et les modules de stockage sont inchangés.

## Vérification

Les contrôles automatisés couvrent les calculs, la navigation, la sélection des comptes, le masquage, les échéances, le graphique, les contours responsifs et la réduction des animations. Le test de mise à jour ouvre l’ancien build sur un même serveur local, écrit en IndexedDB, remplace les ressources, renouvelle le service worker puis contrôle les données après rechargement. Les captures sont produites avec les données fictives de la démonstration.

Les formats iPhone, iPad et Mac sont des dimensions de fenêtre Chromium. L’ajout à l’écran d’accueil et au Dock reste à confirmer dans Safari sur les appareils concernés. Le manifeste, les icônes et le rechargement hors ligne ont été vérifiés automatiquement.

Pour produire les captures, lancer le serveur local et Chromium avec accès CDP, puis exécuter `FINANCE_BETA=1 FINANCE_SCREENSHOTS=/chemin/des/captures FINANCE_URL=http://127.0.0.1:3001/ node tests/navigateur.mjs`. Exécuter les calculs avec `node tests/prevision.test.mjs`.

Résultats de la livraison : **9 tests de calcul et 20 vérifications Chromium réussis**. Le test de mise à jour a mis en évidence une réutilisation possible du cache HTTP lors du préchargement. Le nouveau service worker recharge les ressources sur le réseau pendant son installation. Le test complet a ensuite confirmé le remplacement du cache et la conservation des données.

Les visuels de validation couvrent 390 × 844, 820 × 1180 et 1440 × 1000 pixels. Les icônes ont été comparées octet pour octet avec les fichiers fournis.

L’hébergement redirige `/index.html` vers `/`. Le service worker sert la réponse canonique mise en cache pour le démarrage hors ligne, tout en conservant le lien de lancement du manifeste.
