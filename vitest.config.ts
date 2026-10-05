import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// mêmes réglages que l'application (ressources .glb) + options de test
export default mergeConfig(
  viteConfig,
  defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node' } }),
);
