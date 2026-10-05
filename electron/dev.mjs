// Développement de l'application de bureau : serveur Vite + Electron (rechargement à chaud).
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const server = await createServer({ server: { port: 5174, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
console.log(`Vite : ${url}`);

// --no-sandbox : sous Ubuntu 24.04, le bac à sable de Chromium n'est pas utilisable depuis node_modules
// (restriction AppArmor) ; l'application installée (.deb), elle, l'utilise.
const electron = spawn(require('electron'), ['.', '--no-sandbox'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url },
});
electron.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
