# Balance Beta · Mission 3F.3

## Audit

Point de départ `e5347ca` sur `finance-beta`. Références [3F](RAPPORT-MISSION-3F.md), [3F.1](RAPPORT-MISSION-3F.1.md) et [3F.2](RAPPORT-MISSION-3F.2.md).

Le formulaire Dépenses enregistre une date future dans les règles d’échéance. Le précédent historique de Dépenses parcourait uniquement les écritures, tandis que le compte joint montrait les échéances restantes de la période. Une taxe future enregistrée pouvait donc manquer dans l’historique consulté. Pour un débit réel, un mois ou un compte filtré pouvait le masquer. Ces chemins sont reproductibles sans perte de données. Le statut de l’opération personnelle de l’utilisateur reste inconnu.

La confirmation affiche désormais un accès à la fiche du débit enregistré ou au jour de l’échéance dans le calendrier. Les échéances disposent d’une rubrique distincte dans Dépenses. La carte du compte joint donne accès à ses mouvements et à ses dépenses. Les détails d’une dépense commune affichent l’intégralité et les quotes-parts.

## Règles d’affichage

- **Budget personnel** utilise les parts personnelles. **Débits des comptes personnels** et **Débits du compte joint** utilisent le montant intégral des opérations datées de leurs comptes. Les virements internes sont exclus des totaux de dépenses.
- Une écriture future ne rejoint pas les totaux réalisés. Un ancien débit sans date reste consultable. Les écritures historiques non fixes suivies seulement par mois restent comptées dans le budget personnel, selon le fonctionnement historique. Une référence de charge fixe sans date reste visible sans entrer dans le total.
- Une dépense exceptionnelle qualifiée de fixe ou variable conserve cette nature dans les analyses. Les opérations à nature inconnue restent à classer. Les dépenses exceptionnelles restent exclues du plafond courant selon le moteur existant.
- Le total, la répartition et les catégories lisent la même sélection réalisée. Le graphique privilégie les montants positifs, tandis que les montants nets et les écritures sont visibles dans la liste.

## Ergonomie

- **Recherche** locale sur les écritures, les mouvements, les espèces, les règles de participation, les échéances et les financements. Les mots sont normalisés pour la casse et les accents. La recherche ne dépend pas du mois affiché. Un virement est listé une fois. Une règle ponctuelle rapprochée est représentée par son écriture. Une règle récurrente reste consultable comme règle. En mode masqué, la recherche ne rapproche pas les montants et les proportions sont supprimées.
- **Dépenses** regroupe les transactions et l’anneau de répartition dans deux cartes. La période, le périmètre et les filtres sont communs. Les catégories ont des couleurs stables avec personnalisation SVG locale. Renommer ou réaffecter une catégorie conserve les écritures et les identifiants. Retirer une catégorie personnalisée peut conserver son libellé historique.
- **Revenus** affiche l’objectif commun au Résumé et six mois budgétaires se terminant au mois courant, avec cumul et moyenne. Le mois courant est provisoire. L’historique complet et les dates ou mois de perception restent accessibles. Les revenus du compte joint et les virements ne sont pas déclarés comme revenus personnels.
- **Comptes** compacte la grille des comptes courants, maintient les cartes d’épargne et jointes en pleine largeur et propose quatre raccourcis. Les modules Virements internes et Contrôles de solde restent à leur place.
- Les fenêtres réutilisent les styles Balance et attendent les écritures de modification ou de suppression avant de confirmer. Le cache PWA passe de v11 à v12. Le stockage, les sauvegardes et le manifeste conservent leurs formats.

## Navigation iOS

La navigation est fixe et se trouve hors de la section animée. L’audit CSS n’a identifié ni `transform`, ni `filter`, ni `perspective` sur un parent fixant un autre repère. Le problème reproductible par géométrie est que `position: fixed` s’appuyait uniquement sur le viewport de mise en page et les zones de sécurité. Le décalage entre ce viewport et la zone visible au défilement, lors de rotation ou d’ouverture du clavier reste une cause plausible sur Safari standalone. Le symptôme matériel n’a pas été reproduit ici.

La barre utilise le bord du viewport visuel lorsque disponible et garde les zones de sécurité. Les mises à jour sont regroupées par image, avec neutralisation du décalage pendant le zoom. Sur mobile, une fenêtre ouverte ou un clavier détecté masque la barre. La fenêtre suit la hauteur visible, et la fin des listes garde une marge. Les vérifications physiques restantes sont le mode standalone sur iPhone, le clavier natif, les orientations et les changements de hauteur liés aux barres système.

## Tests et captures

- 18 tests de prévision et 6 tests LEP réussis.
- Chromium a réussi 46 scénarios et vérifie la taxe fictive de 1 200 € réalisée et l’échéance future séparée, les 600 € de quote-part, le compte personnel intact, la recherche par nom, montant, compte et catégorie, le masquage, les six mois de revenus, la persistance, le hors-ligne et le renouvellement du cache.
- Les vues sont contrôlées aux formats iPhone, iPad et ordinateur en clair et sombre. Le contrôle automatisé de la barre couvre un défilement jusqu’en bas et l’ouverture puis la fermeture de la recherche. WebKit, clavier iOS et iPhone physique n’ont pas été testés.
- Les captures d’avant et après sont exclusivement fictives et livrées dans `balance-3f3-captures.zip`.

## Commits

1. `d4fab8c` – Visibilité après enregistrement.
2. `da474b2` – Recherche locale.
3. `b4e7904` – Transactions et périmètres.
4. `c3fc5be` – Répartition et catégories.
5. `c052e53` – Revenus.
6. `eec07d9` – Comptes et raccourcis.
7. `bca8568` – Navigation et viewport.
8. `a2aa01f` – Fenêtres et écritures.
9. Le commit contenant ce rapport regroupe les tests, les ajustements de validation et le renouvellement PWA.
