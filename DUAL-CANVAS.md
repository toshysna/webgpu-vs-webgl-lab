# Laboratoire Dual-Canvas

## Démarrage

Utiliser Node 24 ou Node 22 à partir de 22.23.4. Depuis la racine du projet, lancer `npm ci`, puis `npm run dev`. Ouvrir le chemin `/webgpu-vs-webgl-lab/lab/dual-canvas/` sur le serveur Astro. Pour WebGPU, utiliser localhost ou HTTPS avec un navigateur et un adaptateur compatibles.

- `npm run build` génère les pages statiques dans `dist/`.
- `npm test` contrôle les quatre GLB, le cadrage, les arêtes, la simulation CPU et les indicateurs de comparaison.
- Après génération des types Astro, `npx tsc --noEmit --skipLibCheck` vérifie les fichiers TypeScript.
- Le workflow fourni dans `.github/workflows/deploy.yml` publie sur GitHub Pages après un push sur `main` si Pages est configuré pour GitHub Actions. Le préfixe du dépôt est défini dans `astro.config.mjs`.

## Fonctionnement

La page Starlight monte `src/components/DualCanvasLab.astro`. Le contrôleur dans `src/lab/` pilote deux contextes natifs indépendants. Les classes dans `src/engines/webgl/WebGL2Engine.ts` et `src/engines/webgpu/WebGPUEngine.ts` reprennent les fonctions des viewers v7 sans variables globales ni boucle de rendu indépendante. Les anciens points d’entrée JavaScript restent disponibles pour référence. Le laboratoire ne charge pas leurs boucles ou leurs widgets.

Les deux API partagent le décodage GLB, les données des sommets, les matrices, le nombre de pixels et les conditions initiales de la simulation. Elles dessinent directement via WebGL2 et WebGPU. Le rendu PBR combine GGX, une table de réflexion de studio et les facteurs métal/rugosité du GLB. Les shaders du laboratoire ont évolué depuis les viewers v7. Les chiffres historiques de la documentation ne constituent donc pas une référence de performance directement comparable.

Les modèles sont dans `public/models/`. Le script facultatif `python3 scripts/models.py` permet de les régénérer avec NumPy. L’import lit en mémoire des GLB 2.0 autonomes, statiques et triangulés, avec textures intégrées et un premier jeu d’UV. Les animations, le skinning, les extensions de compression, les textures externes, les accesseurs sparse et la transparence progressive ne sont pas pris en charge. La limite du sélecteur est de 256 Mio. Les ressources décodées et les triangles sont également plafonnés. Aucun modèle importé n’est envoyé au serveur.

## Comparer les moteurs

Les particules sont désactivées au départ. Cliquer sur un mode démarre la même simulation des deux côtés. Le Render Bundle est activé au démarrage si WebGPU est disponible.

- **N-corps** démarre avec 1 000 particules. Observer le coût CPU moyen et le P95. WebGL2 simule la gravité sur le CPU puis envoie les particules. WebGPU encode un calcul exécuté sur le GPU.
- **Explosion** démarre avec 20 000 particules. Sur le nœud torique, la charge dynamique est de 640 224 octets par image en WebGL2 et de 240 octets en WebGPU. Ces chiffres décrivent les données passées aux API, hors initialisation et réinitialisation de la simulation. Ils ne mesurent ni le trafic physique ni un gain de vitesse.
- **125 objets** permet de comparer le nombre de commandes. Couper les particules, puis basculer le Render Bundle. WebGPU passe de 125 appels de dessin directs à une seule exécution de bundle. Les 125 dessins restent effectués. Le dessin des particules, si activé, ajoute une commande directe par vue.

Le CSV inclut `draw_commands_cpu` pour les appels directs de dessin et les exécutions de bundles, et `dynamic_bytes` pour les octets dynamiques. Ces colonnes restent vides en aperçu logiciel.

## Interpréter une mesure

- Les deux vues partagent un même `requestAnimationFrame`. Les FPS sont calculés par fenêtre de 500 ms et le temps entre images sur les 20 derniers intervalles. Les courbes montrent les 120 derniers coûts CPU par vue sur une échelle commune. Le P95 CPU est le 95ᵉ percentile de ces durées. Les FPS mesurent la cadence du couple et ne départagent pas à eux seuls les API.
- Le coût CPU moyen couvre la préparation et la soumission par vue. Il ne mesure pas le temps d’exécution GPU. L’ordre de soumission alterne à chaque image. La création du pipeline mesure le temps CPU des appels d’initialisation, qui peuvent différer la compilation sur le pilote.
- Les buffers du modèle comprennent les sommets, les indices, les uniformes et les arêtes déjà chargées. Ce chiffre exclut les textures, le pilote et les cibles de rendu. Le DPR automatique est plafonné à 2. Les deux vues appliquent ensemble les plafonds de résolution. La valeur réellement utilisée apparaît sur la scène.
- Les draw calls comptent les commandes de dessin, y compris celles enregistrées dans un bundle. Un bundle est exécuté une fois par image. En filaire, le moteur soumet les trois arêtes de chaque triangle sous forme de lignes, donc zéro triangle dessiné.
- Dans Réglages, Mesures détaillées permet d’exporter les 1 800 derniers échantillons par vue. Associer les lignes avec `raf_ms`. La colonne `view` indique le panneau et `backend` le moteur utilisé. Les changements de modèle, résolution, simulation ou mode réinitialisent la fenêtre de mesure.
- Un badge **Aperçu CPU** signale un rendu de secours approximatif par rasterisation logicielle. Il ne permet pas de mesurer l’API absente et peut affecter la cadence de l’autre vue. Agrandir la vue native pour l’isoler. Pour comparer, vérifier que les deux badges indiquent **Actif**.
- La simulation utilise un pas commun plafonné à 50 ms et des états successifs distincts. En vue double, la limite est de 20 000 particules en explosion et de 1 000 en N-corps. En WebGPU natif seul, les limites passent respectivement à 1 000 000 et 5 000. L’explosion redémarre périodiquement.
