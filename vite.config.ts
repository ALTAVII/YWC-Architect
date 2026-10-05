import { defineConfig } from 'vite';

// chemins relatifs : la version construite s'ouvre aussi depuis le disque (application de bureau)
export default defineConfig({
  base: './',
  // modèles 3D (glTF binaire) traités comme des ressources
  assetsInclude: ['**/*.glb'],
  // three.js (vue 3D) pèse ~500 ko et ne peut pas être réduit : chargé à part, en arrière-plan
  build: {
    chunkSizeWarningLimit: 700,
    // les modèles 3D (< 200 ko) sont intégrés en data URL : le chargement fonctionne aussi depuis file:// (Electron)
    assetsInlineLimit: 200_000,
  },
});
