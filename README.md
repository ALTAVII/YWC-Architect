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

Une partie du catalogue utilise de vrais modèles 3D (glTF), tous en CC0 (voir `src/assets/models/CREDITS.md`) :

- **réalistes** (textures PBR) de [Poly Haven](https://polyhaven.com) : canapés, fauteuil, pouf, tables, chaise, bibliothèque, buffet, commode, chevet, plante, miroir, cuisinière ;
- **simplifiés** du « Furniture Kit » de [Kenney](https://kenney.nl) pour le reste : cuisine, salle de bain, lits, lampes, tapis, etc.

Les autres pièces gardent le modèle dessiné par le code (`src/furniture3d.ts`), qui sert aussi de repli pendant le chargement d'un modèle. La vue 3D ajoute un éclairage d'ambiance (reflets) aux modèles.

- `src/models3d.ts` : table type du catalogue → fichier `.glb`, chargement à la demande, mise à l'échelle sur les dimensions de la pièce, rotation de remise de face (`FRONT_FIX`).
- Pour ajouter un modèle : déposer le `.glb` dans `src/assets/models/` (centré ou non, l'avant vers +z ; sinon l'ajouter à `FRONT_FIX`), l'associer à un type dans `MODEL_OF` et le citer dans `CREDITS.md`. Les tests vérifient que chaque fichier est utilisé et que chaque modèle remplit exactement ses dimensions.
- Pour alléger des modèles Poly Haven : `npx @gltf-transform/cli copy x_1k.gltf x.glb` puis `npx @gltf-transform/cli webp x.glb x.glb --quality 80`.
- Les modèles sont intégrés au build en data URL (`assetsInlineLimit`) pour fonctionner aussi depuis `file://` (Electron) ; chacun n'est chargé que lorsqu'une pièce de ce type est affichée.

## Qualité

`npm run check` lance les types, ESLint et les tests ; `npm run format` applique Prettier.
