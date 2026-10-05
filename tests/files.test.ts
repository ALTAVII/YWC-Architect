// @vitest-environment jsdom
// Cycle complet de l'application de bureau, sans navigateur : ouvrir, modifier, enregistrer, rouvrir.
// Les vrais modules de l'interface sont chargés sur le vrai index.html ; seuls le dessin (canvas), la 3D
// et le pont Electron (window.desktop) sont simulés.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMAT_VERSION } from '../src/model';

vi.mock('../src/view3d', () => ({
  View3D: class {
    onMode = () => {};
    capturesKeys = false;
    fit() {}
    top() {}
    setMode() {}
    setPose() {}
    pose() {
      return { pos: [0, 0, 0], target: [0, 0, 0] };
    }
    capture() {
      return null;
    }
  },
}));

const noop: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : noop),
  apply: () => noop,
  set: () => true,
});

interface FakeDesktop {
  open: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  setDirty: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  ready: ReturnType<typeof vi.fn>;
  onMenu: ReturnType<typeof vi.fn>;
  onOpenFile: ReturnType<typeof vi.fn>;
}

let desktop: FakeDesktop;

/** Charge l'interface sur une page neuve ; retourne les modules utiles. */
async function boot() {
  vi.resetModules();
  document.documentElement.innerHTML = readFileSync('index.html', 'utf8');
  desktop = {
    open: vi.fn(),
    save: vi.fn(async (_text: string, path: string | null) => path ?? '/projets/maison.ywc'),
    setDirty: vi.fn(),
    close: vi.fn(),
    ready: vi.fn(),
    onMenu: vi.fn(),
    onOpenFile: vi.fn(),
  };
  (window as unknown as { desktop: FakeDesktop }).desktop = desktop;
  const ctx = await import('../src/ui/ctx');
  const persistence = await import('../src/ui/persistence');
  const files = await import('../src/ui/files');
  persistence.initPersistence();
  files.initFiles();
  return { ...ctx, ...files };
}

const toasts = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent);

/** localStorage en mémoire : celui de Node 25 exige un fichier de stockage et masque celui de jsdom */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

// minuteries simulées : les écritures différées d'un test ne doivent pas déborder sur le suivant
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  vi.stubGlobal('indexedDB', undefined);
  HTMLCanvasElement.prototype.getContext = (() => noop) as unknown as HTMLCanvasElement['getContext'];
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  document.body.innerHTML = '';
});

const project = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: FORMAT_VERSION,
    levels: [
      {
        name: 'RDC',
        walls: [
          { id: 'w1', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } },
          { id: 'w2', a: { x: 4, y: 0 }, b: { x: 4, y: 3 } },
        ],
      },
    ],
    ...extra,
  });

describe('enregistrer', () => {
  it("un projet neuf n'est pas modifié ; une modification le rend « à enregistrer »", async () => {
    const { store, isDirty } = await boot();
    expect(isDirty()).toBe(false);
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    store.emit();
    expect(isDirty()).toBe(true);
  });

  it('enregistre le projet (avec sa version), le marque propre et prévient', async () => {
    const { store, isDirty, saveProject } = await boot();
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    store.emit();
    expect(await saveProject()).toBe(true);
    const [text, path, saveAs] = desktop.save.mock.calls[0];
    expect(path).toBeNull();
    expect(saveAs).toBe(false);
    const saved = JSON.parse(text);
    expect(saved.version).toBe(FORMAT_VERSION);
    expect(saved.levels[0].walls).toHaveLength(1);
    expect(isDirty()).toBe(false);
    expect(toasts()).toContain('Projet enregistré');
    expect(document.getElementById('save-state')?.textContent).toBe('Enregistré');
  });

  it('réutilise le chemin du fichier au second enregistrement', async () => {
    const { saveProject, store } = await boot();
    await saveProject();
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 1, y: 0 });
    store.emit();
    await saveProject();
    expect(desktop.save.mock.calls[1][1]).toBe('/projets/maison.ywc');
    await saveProject(true);
    expect(desktop.save.mock.calls[2][2]).toBe(true);
  });

  it('une annulation de la boîte « Enregistrer sous » laisse le projet modifié', async () => {
    const { store, isDirty, saveProject } = await boot();
    desktop.save.mockResolvedValueOnce(null);
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    store.emit();
    expect(await saveProject()).toBe(false);
    expect(isDirty()).toBe(true);
  });

  it("une erreur d'écriture est signalée sans perdre les modifications", async () => {
    const { store, isDirty, saveProject } = await boot();
    desktop.save.mockRejectedValueOnce(new Error('disque plein'));
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    store.emit();
    expect(await saveProject()).toBe(false);
    expect(toasts().join()).toContain('disque plein');
    expect(isDirty()).toBe(true);
  });
});

describe('ouvrir', () => {
  it('charge un projet, le marque propre et mémorise son chemin', async () => {
    const { store, isDirty, openProject, saveProject } = await boot();
    desktop.open.mockResolvedValueOnce({ path: '/projets/a.ywc', text: project() });
    await openProject();
    expect(store.doc.levels[0].name).toBe('RDC');
    expect(store.level.walls).toHaveLength(2);
    expect(isDirty()).toBe(false);
    await saveProject();
    expect(desktop.save.mock.calls[0][1]).toBe('/projets/a.ywc');
  });

  it("demande confirmation avant d'écraser des modifications, et respecte un refus", async () => {
    const { store, openProject } = await boot();
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    store.emit();
    vi.mocked(confirm).mockReturnValueOnce(false);
    await openProject();
    expect(desktop.open).not.toHaveBeenCalled();
    expect(store.level.walls).toHaveLength(1);
  });

  it('une ouverture annulée ne change rien', async () => {
    const { store, openProject } = await boot();
    desktop.open.mockResolvedValueOnce(null);
    await openProject();
    expect(store.level.walls).toHaveLength(0);
  });

  it('refuse un fichier illisible avec un message, sans toucher au projet', async () => {
    const { store, openProject } = await boot();
    desktop.open.mockResolvedValueOnce({ path: '/x.ywc', text: 'pas du json' });
    await openProject();
    expect(toasts()).toContain('Fichier de projet invalide.');
    desktop.open.mockResolvedValueOnce({ path: '/y.ywc', text: '{"foo":1}' });
    await openProject();
    expect(toasts().filter((t) => t === 'Fichier de projet invalide.')).toHaveLength(2);
    expect(store.level.walls).toHaveLength(0);
    expect(store.canUndo).toBe(false);
  });

  it('refuse un fichier créé par une version plus récente', async () => {
    const { store, openProject } = await boot();
    desktop.open.mockResolvedValueOnce({ path: '/z.ywc', text: project({ version: FORMAT_VERSION + 5 }) });
    await openProject();
    expect(toasts().join()).toContain('version plus récente');
    expect(store.level.walls).toHaveLength(0);
  });

  it('ouvrir est annulable (Ctrl+Z revient au projet précédent)', async () => {
    const { store, openProject } = await boot();
    store.checkpoint();
    store.addWall({ x: 0, y: 0 }, { x: 1, y: 0 });
    store.emit();
    desktop.open.mockResolvedValueOnce({ path: '/a.ywc', text: project() });
    await openProject();
    expect(store.level.walls).toHaveLength(2);
    store.undo();
    expect(store.level.walls).toHaveLength(1);
  });

  it('écarte les images qui ne sont pas des images en data URL', async () => {
    const { store, openProject } = await boot();
    const png = 'data:image/png;base64,AAAA';
    desktop.open.mockResolvedValueOnce({
      path: '/img.ywc',
      text: project({ images: { ok: png, mauvais: 'http://exemple.fr/x.png', script: 'data:text/html;base64,AAAA' } }),
    });
    await openProject();
    expect(Object.keys(store.images)).toEqual(['ok']);
  });
});

describe('cycle complet', () => {
  it('ouvrir, modifier, enregistrer, rouvrir : le contenu est identique', async () => {
    const { store, openProject, saveProject, isDirty } = await boot();
    desktop.open.mockResolvedValueOnce({ path: '/p.ywc', text: project() });
    await openProject();
    store.checkpoint();
    store.addWall({ x: 4, y: 3 }, { x: 0, y: 3 });
    store.emit();
    expect(isDirty()).toBe(true);
    await saveProject();
    const written = desktop.save.mock.calls[0][0] as string;

    const second = await boot();
    desktop.open.mockResolvedValueOnce({ path: '/p.ywc', text: written });
    await second.openProject();
    expect(second.store.level.walls).toHaveLength(3);
    expect(JSON.stringify(second.store.doc)).toBe(JSON.stringify(store.doc));
    expect(second.isDirty()).toBe(false);
  });
});

describe('sauvegarde automatique du navigateur', () => {
  it('regroupe les écritures et écrit la version du format', async () => {
    const { store } = await boot();
    for (let i = 0; i < 5; i++) {
      store.checkpoint();
      store.addWall({ x: i, y: 0 }, { x: i, y: 1 });
      store.emit();
    }
    expect(localStorage.getItem('ywc-architect:project')).toBeNull();
    vi.advanceTimersByTime(500);
    const saved = JSON.parse(localStorage.getItem('ywc-architect:project')!);
    expect(saved.version).toBe(FORMAT_VERSION);
    expect(saved.levels[0].walls).toHaveLength(5);
  });

  it('restaure le dernier plan au démarrage', async () => {
    localStorage.setItem('ywc-architect:project', project());
    const { store } = await boot();
    expect(store.level.walls).toHaveLength(2);
  });

  it('ignore un plan mémorisé illisible', async () => {
    localStorage.setItem('ywc-architect:project', '{pas du json');
    const { store } = await boot();
    expect(store.level.walls).toHaveLength(0);
  });
});
