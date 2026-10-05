// Sauvegarde automatique : le plan dans le localStorage, les images (plans de fond, photos) dans IndexedDB.
import { normalize, sortedLevels, uid } from '../model';
import { loadImages, pruneImages, putImages } from '../photos';
import { store } from './ctx';

const STORAGE_KEY = 'ywc-architect:project';

/** images d'un fichier ou du stockage : seules les images en data URL sont conservées */
export function cleanImages(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof v === 'object' && v !== null) {
    for (const [k, d] of Object.entries(v)) if (typeof d === 'string' && d.startsWith('data:image/')) out[k] = d;
  }
  return out;
}

// Sans IndexedDB, les images sont gardées dans le localStorage avec le plan, tant que la place suffit.
let idb: 'pending' | 'ok' | 'off' = typeof indexedDB === 'undefined' ? 'off' : 'pending';
let legacy: Record<string, string> = {};

/** Recharge le dernier plan gardé dans le navigateur. */
function restore(): void {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const raw = JSON.parse(saved);
      store.doc = normalize(raw);
      legacy = cleanImages(raw.images);
      store.images = { ...legacy };
      store.levelId = sortedLevels(store.doc)[0].id;
    }
  } catch {
    /* stockage indisponible ou plan illisible */
  }
}
let warnedStorage = false;
function warnStorage(): void {
  if (warnedStorage) return;
  warnedStorage = true;
  const bar = document.createElement('div');
  bar.id = 'storage-warning';
  bar.setAttribute('role', 'alert');
  bar.textContent =
    'Sauvegarde automatique partielle : les images sont trop lourdes pour le stockage du navigateur. Utilisez « Enregistrer » pour ne rien perdre.';
  const close = document.createElement('button');
  close.textContent = '×';
  close.title = 'Fermer';
  close.onclick = () => bar.remove();
  bar.append(close);
  document.body.append(bar);
}
function writeAutosave(): void {
  try {
    localStorage.setItem(STORAGE_KEY, idb === 'ok' ? store.docJson() : store.serialize());
  } catch {
    // quota dépassé (images trop lourdes) : on garde au moins le plan
    try {
      localStorage.setItem(STORAGE_KEY, store.docJson());
    } catch {
      /* ignore */
    }
    warnStorage();
  }
}
// la sérialisation complète du plan est regroupée : une seule écriture par rafale de modifications
let autosaveTimer: number | undefined;
function autosave(): void {
  autosaveTimer ??= window.setTimeout(flushAutosave, 400);
}
function flushAutosave(): void {
  if (autosaveTimer === undefined) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = undefined;
  writeAutosave();
}

/** images ajoutées pendant la session (à ne pas supprimer au nettoyage) */
const freshImages = new Set<string>();
export function storeImages(images: Record<string, string>): void {
  Object.keys(images).forEach((k) => freshImages.add(k));
  if (idb === 'off') return;
  putImages(images).catch(() => {
    idb = 'off';
    autosave();
  });
}
/** Ajoute une image (plan de fond, photo) au projet ; retourne sa clé. */
export function addImage(dataUrl: string): string {
  const id = uid();
  store.images[id] = dataUrl;
  storeImages({ [id]: dataUrl });
  return id;
}

/** À appeler une fois, avant d'afficher quoi que ce soit : restaure le plan et lance la sauvegarde automatique. */
export function initPersistence(): void {
  restore();
  window.addEventListener('pagehide', flushAutosave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAutosave();
  });
  store.subscribe(autosave);
  if (idb !== 'pending') return;
  (async () => {
    try {
      if (Object.keys(legacy).length) await putImages(legacy);
      const stored = await loadImages();
      store.images = { ...stored, ...store.images };
      await pruneImages(new Set([...store.imageIds(), ...freshImages]));
      idb = 'ok';
      store.emit();
    } catch {
      idb = 'off';
      autosave();
    }
  })();
}
