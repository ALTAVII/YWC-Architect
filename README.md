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

- `src/model.ts` : modèle, validation, historique d'annulation
- `src/rooms.ts`, `src/autodims.ts` : détection des pièces, cotation automatique
- `src/plan2d.ts`, `src/view3d.ts`, `src/elevation.ts` : vues plan, 3D, élévations
- `src/pdf.ts` : export PDF
- `electron/` : processus principal et pont `preload`
- `tests/` : tests Vitest
