import { defineConfig } from 'vite';

// chemins relatifs : la version construite s'ouvre aussi depuis le disque (application de bureau)
export default defineConfig({
  base: './',
  // three.js (vue 3D) pèse ~500 ko et ne peut pas être réduit : chargé à part, en arrière-plan
  build: { chunkSizeWarningLimit: 600 },
});
