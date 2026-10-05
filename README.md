# YWC Architect

Logiciel de plans 2D/3D pour préparer des travaux : murs, ouvertures, meubles, niveaux, coupes, photos de l'existant, vues 3D mémorisées, export PDF/PNG. Fonctionne dans le navigateur ou comme application de bureau (Electron).

## Développement

Node ≥ 22.12 (voir `.nvmrc`).

```sh
npm install
npm run dev          # navigateur (Vite)
npm run desktop:dev  # application de bureau avec rechargement à chaud
npm run check        # types + tests
npm run build        # vérification des types + build dans dist/
```

## Application de bureau

```sh
npm run desktop           # build + lancement
npm run desktop:dist      # paquets Linux (.deb, AppImage)
npm run desktop:dist:win  # installeur Windows (à lancer sous Windows)
npm run desktop:dist:mac  # .dmg (à lancer sous macOS)
```

Sous Ubuntu 24.04, le bac à sable de Chromium est refusé par AppArmor pour un Electron lancé depuis `node_modules` : les scripts de développement passent `--no-sandbox`. L'application installée l'utilise normalement.

## Données

- Fichiers de projet `.ywc` (JSON) ; en navigateur, export `projet.json`.
- Sauvegarde automatique dans le navigateur : plan dans `localStorage`, images dans IndexedDB. Un bandeau prévient si le stockage est insuffisant.
- Les fichiers lus sont validés (`normalize` dans `src/model.ts`) : les entrées invalides sont écartées.

## Structure

- `src/model.ts` : modèle, validation et migration du format (`FORMAT_VERSION`), historique d'annulation
- `src/rooms.ts`, `src/autodims.ts` : détection des pièces, cotation automatique
- `src/plan2d.ts` (interaction), `src/plan2d-draw.ts` (rendu), `src/view3d.ts`, `src/elevation.ts` : vues plan, 3D, élévations
- `src/pdf.ts` : export PDF
- `src/main.ts` : assemblage ; `src/ui/` : un module par panneau (`ctx` objets partagés, `persistence` sauvegarde auto, `files` projets, `props` propriétés, `photos`, `elev`, `pdf`, etc.). Chaque module expose une fonction `initXxx()` appelée par `main.ts`.
- `electron/` : processus principal et pont `preload`
- `tests/` : tests Vitest (modèle, plan 2D simulé dans jsdom, élévations, PDF, cycle ouvrir/enregistrer)

## Modèles 3D

Tout le mobilier et la décoration viennent d'un seul jeu de modèles réalistes (textures PBR) :
[Amazon Berkeley Objects (ABO)](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), licence **CC BY 4.0**
— l'attribution est obligatoire : voir `src/assets/models/CREDITS.md`, l'aide et la boîte « À propos ». Les gammes
retenues (Rivet, Movian, Stone & Beam) donnent un style contemporain cohérent : tissus gris clair, chêne et noyer, métal noir.

ABO ne contient ni cuisine équipée, ni sanitaires, ni électroménager, ni équipements techniques : ces pièces sont
dessinées par le code (`src/furniture3d.ts`) avec les mêmes matières réalistes (`src/materials3d.ts` : laqué, chêne,
inox, chrome, céramique, verre, quartz…) et aux dimensions exactes du plan. Le même code dessine aussi une version
simple des meubles ABO le temps que leur modèle se charge.

- `src/models3d.ts` : table type du catalogue → identifiant ABO, chargement à la demande, mise à l'échelle sur les
  dimensions de la pièce. Les dimensions par défaut du catalogue sont celles des vrais meubles, pour ne pas les déformer.
- Pour ajouter un modèle ABO : récupérer le GLB d'origine (`3dmodels/original/<chemin>.glb` du jeu ABO), l'alléger avec
  `npx @gltf-transform/cli optimize in.glb out.glb --compress false --texture-compress webp --texture-size 1024 --simplify true`,
  le déposer sous `src/assets/models/<identifiant>.glb`, l'associer à un type dans `MODEL_OF` et le citer dans
  `CREDITS.md`. Les tests vérifient que chaque fichier est utilisé, crédité, et que chaque modèle remplit exactement ses
  dimensions.
- Les modèles sont intégrés au build en data URL (`assetsInlineLimit`) pour fonctionner aussi depuis `file://`
  (Electron) ; chacun n'est chargé que lorsqu'une pièce de ce type est affichée.

## Qualité

`npm run check` lance les types, ESLint et les tests ; `npm run format` applique Prettier.
