// Application de bureau : fenêtre, menus, fichiers de projet sur le disque.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const FILTERS = [
  { name: 'Projet YWC Architect', extensions: ['ywc', 'json'] },
  { name: 'Tous les fichiers', extensions: ['*'] },
];

/** @type {BrowserWindow | null} */
let win = null;
let dirty = false;
let forceClose = false;
/** fichier passé en argument (double-clic sur un .ywc), ouvert quand la page est prête */
let pending = fileArg(process.argv);

function fileArg(argv) {
  return argv.slice(1).find((a) => /\.(ywc|json)$/i.test(a) && !a.startsWith('-')) ?? null;
}

async function sendFile(p) {
  if (!win || !p) return;
  try {
    const text = await fs.readFile(p, 'utf8');
    win.webContents.send('file:opened', { path: p, text });
  } catch (e) {
    dialog.showErrorBox('Ouverture impossible', `${p}\n\n${e.message}`);
  }
}

const send = (cmd) => win?.webContents.send('menu', cmd);

function buildMenu() {
  const template = [
    {
      label: 'Fichier',
      submenu: [
        { label: 'Nouveau', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
        { label: 'Ouvrir…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { type: 'separator' },
        { label: 'Enregistrer', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: 'Enregistrer sous…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
        { type: 'separator' },
        { label: 'Exporter en PDF…', accelerator: 'CmdOrCtrl+P', click: () => send('pdf') },
        { label: 'Exporter le plan en PNG…', click: () => send('png') },
        { type: 'separator' },
        { label: 'Quitter', accelerator: 'CmdOrCtrl+Q', click: () => win?.close() },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Zoom avant', role: 'zoomIn' },
        { label: 'Zoom arrière', role: 'zoomOut' },
        { label: 'Taille réelle', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Plein écran', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Recharger', role: 'reload' },
        { label: 'Outils de développement', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Aide',
      submenu: [
        {
          label: 'À propos de YWC Architect',
          click: () =>
            dialog.showMessageBox(win, {
              type: 'info',
              title: 'À propos',
              message: `YWC Architect ${app.getVersion()}`,
              detail:
                'Plans 2D/3D pour préparer des travaux.\n\nModèles 3D de meubles : Poly Haven (polyhaven.com) et Kenney (kenney.nl), licence CC0.',
            }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'YWC Architect',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f7f8fa',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // l'application ne charge que ses propres fichiers : pas de navigation ni de fenêtres externes
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!DEV_URL || !url.startsWith(DEV_URL)) e.preventDefault();
  });
  win.on('close', (e) => {
    if (forceClose || !dirty) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Enregistrer', 'Ne pas enregistrer', 'Annuler'],
      defaultId: 0,
      cancelId: 2,
      title: 'Modifications non enregistrées',
      message: 'Enregistrer les modifications du projet avant de fermer ?',
    });
    if (r === 1) return;
    e.preventDefault();
    if (r === 0) send('save-and-close');
  });
  win.on('closed', () => (win = null));
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('file:open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Ouvrir un projet', filters: FILTERS, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  try {
    return { path: p, text: await fs.readFile(p, 'utf8') };
  } catch (e) {
    dialog.showErrorBox(
      'Ouverture impossible',
      `${p}

${e.message}`,
    );
    return null;
  }
});

/** chemin de projet acceptable : absolu, avec l'extension d'un projet (la page ne peut pas écrire ailleurs) */
const isProjectPath = (p) => typeof p === 'string' && path.isAbsolute(p) && /.(ywc|json)$/i.test(p);

ipcMain.handle('file:save', async (_e, { text, path: p, saveAs, name }) => {
  if (typeof text !== 'string') throw new Error('contenu invalide');
  if (!isProjectPath(p)) p = null;
  let target = saveAs ? null : p;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Enregistrer le projet',
      defaultPath: p ?? path.join(app.getPath('documents'), `${name || 'projet'}.ywc`),
      filters: FILTERS,
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
    if (!path.extname(target)) target += '.ywc';
  }
  // écriture dans un fichier temporaire puis renommage : pas de projet à moitié écrit en cas de coupure
  const tmp = `${target}.tmp`;
  try {
    await fs.writeFile(tmp, text, 'utf8');
    await fs.rename(tmp, target);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  app.addRecentDocument(target);
  return target;
});

ipcMain.on('app:dirty', (_e, d) => {
  dirty = !!d;
  win?.setDocumentEdited(dirty);
});
ipcMain.on('app:close', () => {
  forceClose = true;
  win?.close();
});
ipcMain.on('app:ready', () => {
  sendFile(pending);
  pending = null;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    sendFile(fileArg(argv));
  });
  app.whenReady().then(() => {
    buildMenu();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
