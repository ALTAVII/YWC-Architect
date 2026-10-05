import { autoDimensions } from './autodims';
import { DesktopFile, desktop } from './desktop';
import { CATALOG, CATEGORIES, Shape, catalogEntry, symbol } from './catalog';
import {
  ElevDrawing,
  ElevEntry,
  ElevTarget,
  buildDrawing,
  elevationEntries,
  facadeDrawing,
  findEntry,
  furnishedSides,
  sectionDrawing,
  sideOfItem,
  wallElevation,
} from './elevation';
import { ElevPane } from './elevpane';
import { FLOORS, PAINTS } from './materials';
import {
  AutoDims,
  Item,
  Level,
  Opening,
  Photo,
  Pt,
  STATUS_LABELS,
  Section,
  Status,
  Store,
  Wall,
  clampOpening,
  FormatError,
  coincident,
  normalize,
  photoNumbers,
  sortedLevels,
  statusOf,
  summary,
  uid,
  wallDir,
  wallLength,
} from './model';
import { Clip, SelItem, copy, mirror, paste, removeSelection, rotate90 } from './ops';
import { PdfDims, PdfPhoto, SCALES, ViewGroup, autoScale, exportPdf } from './pdf';
import { PhotoFile, loadImage, loadImages, pruneImages, putImages, readPhoto } from './photos';
import { Plan2D, Tool } from './plan2d';
import { Room, pointInPoly, roomsFor, roomsOf, styleRoom } from './rooms';
import { View3D } from './view3d';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const STORAGE_KEY = 'ywc-architect:project';

const store = new Store();
const plan = new Plan2D($<HTMLCanvasElement>('plan'), store);
const view3d = new View3D($('pane3d'), store);

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number, d = 2) => n.toFixed(d);

/** images d'un fichier ou du stockage : seules les images en data URL sont conservées */
function cleanImages(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof v === 'object' && v !== null) {
    for (const [k, d] of Object.entries(v)) if (typeof d === 'string' && d.startsWith('data:image/')) out[k] = d;
  }
  return out;
}

// ---------- restauration / sauvegarde auto ----------
// Le plan est gardé dans le localStorage ; les images (plans de fond, photos) dans IndexedDB,
// sinon (navigateur sans IndexedDB) dans le localStorage avec le plan, tant que la place suffit.
let idb: 'pending' | 'ok' | 'off' = typeof indexedDB === 'undefined' ? 'off' : 'pending';
let legacy: Record<string, string> = {};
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
  /* stockage indisponible */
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
window.addEventListener('pagehide', flushAutosave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushAutosave();
});
store.subscribe(autosave);

/** images ajoutées pendant la session (à ne pas supprimer au nettoyage) */
const freshImages = new Set<string>();
function storeImages(images: Record<string, string>): void {
  Object.keys(images).forEach((k) => freshImages.add(k));
  if (idb === 'off') return;
  putImages(images).catch(() => {
    idb = 'off';
    autosave();
  });
}
/** Ajoute une image (plan de fond, photo) au projet ; retourne sa clé. */
function addImage(dataUrl: string): string {
  const id = uid();
  store.images[id] = dataUrl;
  storeImages({ [id]: dataUrl });
  return id;
}
if (idb === 'pending') {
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
store.emit();
plan.fit();
view3d.fit();

// ---------- barre d'outils ----------
const hints: Record<Tool, string> = {
  select:
    'Clic : sélectionner · Maj+clic / glisser dans le vide : sélection multiple · glisser : déplacer · flèches : décaler · Ctrl+C/V/D : copier/coller/dupliquer · R : pivoter · clic droit : déplacer la vue',
  wall: 'Clic : poser un point · Maj : angle droit · taper une longueur (cm, ou en m avec « . ») puis Entrée · double-clic / Échap : terminer · Alt : sans magnétisme',
  door: 'Cliquez sur un mur pour poser une porte',
  window: 'Cliquez sur un mur pour poser une fenêtre',
  dimension:
    'Cote : clic sur 2 points (les faces des murs sont accrochées), puis clic pour placer la ligne de cote · Échap : annuler',
  section:
    'Coupe : cliquez les 2 extrémités du trait de coupe, puis un 3e clic du côté à regarder · Maj : angle droit · Échap : annuler',
  photo:
    "Photo : cliquez à l'endroit où la photo a été prise, puis choisissez une ou plusieurs photos · Échap : terminer",
  item: "Clic : poser l'objet (les objets muraux se plaquent contre les murs) · R : tourner de 90° · Échap : terminer",
  erase: 'Cliquez sur un élément pour le supprimer',
  calibrate: "Calibrage : cliquez deux points dont vous connaissez la distance réelle sur l'image",
  bgmove: "Glissez pour déplacer l'image de fond · Échap : terminer",
};

plan.onTool = (t) => {
  document
    .querySelectorAll<HTMLButtonElement>('#tools button')
    .forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  $('hint').textContent = t === 'item' ? `${catalogEntry(plan.itemType).label} — ${hints.item}` : hints[t];
  renderLibrary();
};
document
  .querySelectorAll<HTMLButtonElement>('#tools button')
  .forEach((b) => b.addEventListener('click', () => plan.setTool(b.dataset.tool as Tool)));

let view = 'split';
function setView(v: string): void {
  view = v;
  $('main').className = v === 'split' ? 'split' : `v${v}`;
  document
    .querySelectorAll<HTMLButtonElement>('#views button')
    .forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  refreshElev();
}
document
  .querySelectorAll<HTMLButtonElement>('#views button')
  .forEach((b) => b.addEventListener('click', () => setView(b.dataset.view!)));

$<HTMLSelectElement>('grid').addEventListener('change', (e) => {
  plan.gridStep = parseFloat((e.target as HTMLSelectElement).value);
  plan.invalidate();
});
$('magnet').addEventListener('click', () => {
  plan.magnet = !plan.magnet;
  $('magnet').classList.toggle('active', plan.magnet);
});
const autoSel = $<HTMLSelectElement>('autodims');
autoSel.addEventListener('change', () => {
  store.doc.settings.autoDims = autoSel.value as AutoDims;
  store.emit();
});

$('undo').addEventListener('click', () => store.undo());
$('redo').addEventListener('click', () => store.redo());
$('fit').addEventListener('click', () => {
  plan.fit();
  view3d.fit();
});
// ---------- fichiers ----------
// Dans l'application de bureau, le projet est un fichier sur le disque (titre, « • » si modifié) ;
// dans le navigateur, « Enregistrer » télécharge le projet.
const FILE_KEY = 'ywc-architect:file';
const SAVED_KEY = 'ywc-architect:saved';
let filePath: string | null = null;
let savedJson = JSON.stringify(store.doc);
if (desktop) {
  try {
    filePath = localStorage.getItem(FILE_KEY);
    savedJson = localStorage.getItem(SAVED_KEY) ?? savedJson;
  } catch {
    /* stockage indisponible */
  }
}
// comparaison mise en cache par version du document (pas de resérialisation à chaque lecture)
let dirtyVersion = -1;
let dirtyValue = false;
const isDirty = (): boolean => {
  if (dirtyVersion !== store.version) {
    dirtyVersion = store.version;
    dirtyValue = JSON.stringify(store.doc) !== savedJson;
  }
  return dirtyValue;
};

function updateTitle(): void {
  if (!desktop) return;
  const dirty = isDirty();
  const name = filePath ? filePath.split(/[\\/]/).pop() : 'Sans titre';
  document.title = `${dirty ? '• ' : ''}${name} — YWC Architect`;
  desktop.setDirty(dirty);
}
if (desktop) store.subscribe(updateTitle);

/** Le document affiché correspond au fichier `path` (null : nouveau projet pas encore enregistré). */
function markSaved(path: string | null): void {
  filePath = path;
  savedJson = JSON.stringify(store.doc);
  dirtyVersion = -1;
  try {
    if (path) localStorage.setItem(FILE_KEY, path);
    else localStorage.removeItem(FILE_KEY);
    localStorage.setItem(SAVED_KEY, savedJson);
  } catch {
    /* ignore */
  }
  updateTitle();
}

function loadProject(text: string): boolean {
  try {
    const raw = JSON.parse(text);
    if (!Array.isArray(raw.levels) && !Array.isArray(raw.walls)) throw new Error('format');
    plan.select(null);
    const images = cleanImages(raw.images);
    store.load(raw, images);
    storeImages(images);
    plan.fit();
    view3d.fit();
    return true;
  } catch (e) {
    alert(e instanceof FormatError ? e.message : 'Fichier de projet invalide.');
    return false;
  }
}

const discardChanges = () =>
  !isDirty() || confirm('Le projet en cours a des modifications non enregistrées. Continuer quand même ?');

function download(name: string, href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}

async function saveProject(saveAs = false): Promise<boolean> {
  if (!desktop) {
    const url = URL.createObjectURL(new Blob([store.serialize()], { type: 'application/json' }));
    download('projet.json', url);
    URL.revokeObjectURL(url);
    return true;
  }
  try {
    const p = await desktop.save(store.serialize(), filePath, saveAs, 'projet');
    if (!p) return false;
    markSaved(p);
    return true;
  } catch (e) {
    alert(`Enregistrement impossible : ${(e as Error).message}`);
    return false;
  }
}

async function openProject(): Promise<void> {
  if (!desktop) {
    $<HTMLInputElement>('file').click();
    return;
  }
  if (!discardChanges()) return;
  openDesktopFile(await desktop.open());
}

function openDesktopFile(f: DesktopFile | null): void {
  if (f && loadProject(f.text)) markSaved(f.path);
}

$('new').addEventListener('click', () => {
  const empty = store.doc.levels.every((l) => !l.walls.length && !l.items.length);
  if (desktop ? discardChanges() : empty || confirm('Effacer tout le projet ? (annulable avec Ctrl+Z)')) {
    plan.select(null);
    store.load({});
    if (desktop) markSaved(null);
  }
});
$('save').addEventListener('click', () => saveProject());
$('png').addEventListener('click', () => download('plan.png', plan.png()));
$('open').addEventListener('click', () => openProject());
$<HTMLInputElement>('file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) loadProject(await f.text());
  input.value = '';
});

if (desktop) {
  desktop.onMenu((cmd) => {
    if (cmd === 'new') $('new').click();
    else if (cmd === 'open') openProject();
    else if (cmd === 'save') saveProject();
    else if (cmd === 'saveAs') saveProject(true);
    else if (cmd === 'pdf') $('pdf').click();
    else if (cmd === 'png') $('png').click();
    else if (cmd === 'save-and-close') saveProject().then((ok) => ok && desktop!.close());
  });
  desktop.onOpenFile((f) => discardChanges() && openDesktopFile(f));
}

// ---------- vue 3D ----------
view3d.onMode = (m) => {
  document
    .querySelectorAll<HTMLButtonElement>('#cam button[data-cam]')
    .forEach((b) => b.classList.toggle('active', b.dataset.cam === (m === 'walk' ? 'walk' : 'orbit')));
  $('walk-hint').hidden = m !== 'walk';
};
document.querySelectorAll<HTMLButtonElement>('#cam button[data-cam]').forEach((b) =>
  b.addEventListener('click', () => {
    const c = b.dataset.cam;
    if (c === 'walk') view3d.setMode('walk');
    else if (c === 'top') view3d.top();
    else view3d.fit();
  }),
);

// ---------- vues 3D mémorisées ----------
const SHOT_PX = 1600;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

$('cam-png').addEventListener('click', () => {
  const c = view3d.capture(2400);
  if (!c) return alert("La vue 3D n'est pas affichée.");
  download('vue-3d.png', c.toDataURL('image/png'));
});

$('cam-save').addEventListener('click', () => {
  const c = view3d.capture(SHOT_PX);
  if (!c) return alert("La vue 3D n'est pas affichée.");
  const id = addImage(c.toDataURL('image/jpeg', 0.9));
  const st = store.doc.settings;
  const { pos, target } = view3d.pose();
  edit(() => {
    store.doc.shots.push({
      id: uid(),
      name: `Vue ${store.doc.shots.length + 1}`,
      imageId: id,
      pos,
      target,
      levelId: store.level.id,
      render: st.render,
      showAllLevels: st.showAllLevels,
      hour: st.hour,
      sun: st.date,
      created: today(),
    });
  });
  $<HTMLDetailsElement>('shots-panel').open = true;
});

/** Retrouve la prise de vue : niveau, rendu, soleil et caméra. */
function gotoShot(id: string): void {
  const shot = store.doc.shots.find((x) => x.id === id);
  if (!shot) return;
  if (view === '2d' || view === 'elev') setView('split');
  const st = store.doc.settings;
  Object.assign(st, { render: shot.render, showAllLevels: shot.showAllLevels, hour: shot.hour, date: shot.sun });
  plan.select(null);
  if (store.doc.levels.some((l) => l.id === shot.levelId)) store.levelId = shot.levelId;
  store.emit();
  view3d.setPose(shot.pos, shot.target);
}

let shotsSig = '';
function renderShots(): void {
  const shots = store.doc.shots;
  const sig = JSON.stringify(shots.map((x) => [x.id, x.name, x.imageId, !!store.images[x.imageId]]));
  if (sig === shotsSig) return;
  shotsSig = sig;
  $('shots-count').textContent = shots.length ? `(${shots.length})` : '';
  const box = $('shots');
  box.className = 'shots';
  box.replaceChildren();
  for (const x of shots) {
    const card = document.createElement('div');
    card.className = 'shot';
    const b = document.createElement('button');
    b.title = 'Retrouver cette vue';
    const src = store.images[x.imageId];
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      b.append(img);
    }
    b.addEventListener('click', () => gotoShot(x.id));
    const name = document.createElement('input');
    name.type = 'text';
    name.value = x.name;
    name.title = 'Nom de la vue';
    name.addEventListener('change', () => name.value.trim() && edit(() => (x.name = name.value.trim())));
    const del = button('Supprimer', () => edit(() => store.removeShot(x.id)), 'del');
    card.append(b, name, del);
    box.append(card);
  }
}

// ---------- export PDF ----------
const pdfDlg = $<HTMLDialogElement>('pdfdlg');
const pdfScale = $<HTMLSelectElement>('pdf-scale');
const pdfFormat = $<HTMLSelectElement>('pdf-format');
const pdfLevels = $<HTMLSelectElement>('pdf-levels');
const pdfError = $('pdf-error');
const pdfDims = $<HTMLSelectElement>('pdf-dims');
const pdfPhotos = $<HTMLInputElement>('pdf-photos');
const pdfShots = $<HTMLInputElement>('pdf-shots');

const pdfPageLevels = () =>
  pdfLevels.value === 'all' ? sortedLevels(store.doc).filter((l) => l.walls.length || l.items.length) : [store.level];
const pdfPages = () => pdfPageLevels().map((level) => ({ level, rooms: roomsFor(level, store.version) }));

function fillScales(): void {
  const auto = autoScale(pdfPages(), pdfFormat.value as 'a4' | 'a3', pdfDims.value as PdfDims, pdfPhotos.checked);
  const keep = pdfScale.value;
  pdfScale.replaceChildren(new Option(auto ? `Auto (1/${auto})` : 'Auto (trop grand)', '0'));
  for (const s of SCALES) pdfScale.add(new Option(`1/${s}`, String(s)));
  pdfScale.value = keep && Array.from(pdfScale.options).some((o) => o.value === keep) ? keep : '0';
}
pdfFormat.addEventListener('change', fillScales);
pdfLevels.addEventListener('change', fillScales);
pdfDims.addEventListener('change', fillScales);
pdfPhotos.addEventListener('change', fillScales);

$('pdf').addEventListener('click', () => {
  if (!store.level.walls.length && !store.level.items.length) return alert('Le niveau courant est vide.');
  $('pdf-levels-row').hidden = store.doc.levels.length < 2;
  if (store.doc.levels.length < 2) pdfLevels.value = 'current';
  pdfError.hidden = true;
  const ad = store.doc.settings.autoDims;
  pdfDims.value = ad === 'none' ? 'walls' : ad;
  const hasPhotos = store.doc.levels.some((l) => l.photos.length);
  pdfPhotos.disabled = !hasPhotos;
  if (!hasPhotos) pdfPhotos.checked = false;
  pdfShots.disabled = !store.doc.shots.length;
  if (!store.doc.shots.length) pdfShots.checked = false;
  $<HTMLInputElement>('pdf-sections').disabled = !store.doc.levels.some((l) => l.walls.length);
  fillScales();
  pdfDlg.showModal();
});

/** Photos des niveaux exportés, décodées pour connaître leurs proportions. */
async function reportPhotos(levels: Level[]): Promise<PdfPhoto[]> {
  const nums = photoNumbers(store.doc);
  const out: PdfPhoto[] = [];
  for (const level of levels) {
    const rooms = roomsFor(level, store.version);
    for (const ph of level.photos) {
      const src = store.images[ph.imageId];
      if (!src) continue;
      try {
        const img = await loadImage(src);
        const r = roomAt(rooms, ph.p);
        const room = r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : 'Hors pièce';
        const place = store.doc.levels.length > 1 ? `${room} (${level.name})` : room;
        out.push({
          num: nums.get(ph.id) ?? 0,
          dataUrl: src,
          w: img.naturalWidth,
          h: img.naturalHeight,
          place,
          caption: ph.caption,
          date: ph.date,
        });
      } catch {
        /* image illisible : ignorée */
      }
    }
  }
  return out.sort((a, b) => a.num - b.num);
}

/** Vues 3D mémorisées, décodées pour connaître leurs proportions. */
async function reportShots(): Promise<PdfPhoto[]> {
  const out: PdfPhoto[] = [];
  for (const [i, x] of store.doc.shots.entries()) {
    const src = store.images[x.imageId];
    if (!src) continue;
    try {
      const img = await loadImage(src);
      const level = store.doc.levels.find((l) => l.id === x.levelId);
      const place = store.doc.levels.length > 1 && level ? `${x.name} (${level.name})` : x.name;
      out.push({
        num: i + 1,
        dataUrl: src,
        w: img.naturalWidth,
        h: img.naturalHeight,
        place,
        caption: '',
        date: x.created,
      });
    } catch {
      /* image illisible : ignorée */
    }
  }
  return out;
}

$('pdf-go').addEventListener('click', async (e) => {
  e.preventDefault();
  const go = $<HTMLButtonElement>('pdf-go');
  const pages = pdfPages();
  const multi = store.doc.levels.length > 1;
  const title = $<HTMLInputElement>('pdf-title').value.trim() || 'Projet';
  const views: ViewGroup[] = [];
  if ($<HTMLInputElement>('pdf-elev').checked) {
    // une série par niveau : chaque série a son échelle
    for (const { level, rooms } of pages) {
      const drawings: ElevDrawing[] = [];
      rooms.forEach((r, ri) =>
        furnishedSides(level, r).forEach((si) => {
          const d = wallElevation(store.doc, level, rooms, ri, si);
          if (d) drawings.push(d);
        }),
      );
      views.push({ title: `${title} — élévations des pièces${multi ? ` (${level.name})` : ''}`, drawings });
    }
  }
  if ($<HTMLInputElement>('pdf-sections').checked) {
    const roomsOfL = (l: Level) => roomsFor(l, store.version);
    const drawings = store.doc.sections.map((s) => sectionDrawing(store.doc, s, roomsOfL));
    for (let i = 0; i < 4; i++) {
      const d = facadeDrawing(store.doc, i, store.level.id, roomsOfL);
      if (d) drawings.push(d);
    }
    views.push({ title: `${title} — coupes et façades`, drawings });
  }
  go.disabled = true;
  try {
    const photos = pdfPhotos.checked ? await reportPhotos(pages.map((p) => p.level)) : undefined;
    const shots = pdfShots.checked ? await reportShots() : undefined;
    const err = exportPdf(pages, {
      title: $<HTMLInputElement>('pdf-title').value.trim(),
      scale: parseInt(pdfScale.value, 10),
      format: pdfFormat.value as 'a4' | 'a3',
      dims: pdfDims.value as PdfDims,
      north: store.doc.settings.north,
      levelNames: multi,
      photoNumbers: photos?.length ? photoNumbers(store.doc) : undefined,
      sections: store.doc.sections,
      shots,
      views,
      photos,
    });
    if (err) {
      pdfError.textContent = err;
      pdfError.hidden = false;
    } else {
      pdfDlg.close();
    }
  } finally {
    go.disabled = false;
  }
});

// ---------- presse-papiers et opérations ----------
let clip: Clip | null = null;
let pasteCount = 0;

function doCopy(): boolean {
  const c = copy(store, plan.selection);
  if (!c) return false;
  clip = c;
  pasteCount = 0;
  return true;
}
function doPaste(): void {
  if (!clip) return;
  // même niveau : décalé pour être visible ; autre niveau : à l'aplomb (empiler les étages)
  const off = clip.levelId === store.level.id ? 0.5 * ++pasteCount : 0;
  store.checkpoint();
  const sel = paste(store, clip, off, off);
  store.emit();
  plan.select(sel);
}
function doDuplicate(): void {
  if (!doCopy()) return;
  doPaste();
}
function act(fn: (sel: SelItem[]) => void): void {
  if (!plan.selection.length) return;
  store.checkpoint();
  fn(plan.selection);
  store.level.openings.forEach((o) => {
    const w = store.wall(o.wallId);
    if (w) clampOpening(w, o);
  });
  store.emit();
}

// ---------- clavier ----------
window.addEventListener('keydown', (e) => {
  if (view3d.capturesKeys || document.querySelector('dialog[open]')) return;
  const el = e.target as HTMLElement;
  if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
  plan.modifiers(e);
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') {
      if (e.shiftKey) store.redo();
      else store.undo();
    } else if (k === 'y') store.redo();
    else if (k === 'c') doCopy();
    else if (k === 'x') {
      if (doCopy()) act((s) => removeSelection(store, s));
    } else if (k === 'v') doPaste();
    else if (k === 'd') doDuplicate();
    else if (k === 'a') plan.selectAll();
    else if (k === 's' && !desktop) saveProject();
    else if (k === 'o' && !desktop) openProject();
    else return;
    e.preventDefault();
    return;
  }
  if (plan.key(e)) {
    e.preventDefault();
    return;
  }
  if (e.key.toLowerCase() === 'r' && plan.selection.length) {
    act((s) => rotate90(store, s));
    return;
  }
  const map: Record<string, Tool> = {
    v: 'select',
    w: 'wall',
    d: 'door',
    f: 'window',
    c: 'dimension',
    s: 'section',
    p: 'photo',
    e: 'erase',
  };
  const t = map[e.key.toLowerCase()];
  if (t) plan.setTool(t);
});
window.addEventListener('keyup', (e) => plan.modifiers(e));

// ---------- champs de formulaire ----------
function field(
  label: string,
  value: number | string,
  onChange: (v: string) => void,
  opts: {
    step?: number;
    select?: string[][];
    text?: boolean;
    color?: boolean;
    date?: boolean;
    live?: boolean;
    range?: [number, number, number];
  } = {},
): HTMLElement {
  const row = document.createElement('label');
  row.className = 'row';
  const span = document.createElement('span');
  span.textContent = label;
  let input: HTMLInputElement | HTMLSelectElement;
  if (opts.select) {
    input = document.createElement('select');
    for (const [v, text] of opts.select) input.add(new Option(text, v, false, v === value));
  } else {
    input = document.createElement('input');
    if (opts.range) {
      input.type = 'range';
      [input.min, input.max, input.step] = opts.range.map(String) as [string, string, string];
      input.value = String(value);
    } else {
      input.type = opts.color ? 'color' : opts.date ? 'date' : opts.text ? 'text' : 'number';
      if (input.type === 'number') input.step = String(opts.step ?? 0.05);
      input.value = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value;
    }
  }
  input.addEventListener(opts.live ? 'input' : 'change', () => onChange(input.value));
  row.append(span, input);
  return row;
}

function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  const row = document.createElement('label');
  row.className = 'row';
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(span, input);
  return row;
}

function button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

function btns(...list: HTMLButtonElement[]): HTMLElement {
  const d = document.createElement('div');
  d.className = 'btns';
  d.append(...list);
  return d;
}

/** Applique une modification annulable puis rafraîchit tout. */
function edit(fn: () => void): void {
  store.checkpoint();
  fn();
  store.emit();
}

const positive = (v: string, min = 0.01): number | null => {
  const n = parseFloat(v);
  return isFinite(n) && n >= min ? n : null;
};

const statusOptions = (Object.keys(STATUS_LABELS) as Status[]).map((k) => [k, STATUS_LABELS[k]]);

// ---------- panneau de propriétés ----------
const props = $('props');

function renderProps(): void {
  props.replaceChildren();
  const selection = plan.selection;
  if (!selection.length) {
    props.innerHTML = '<p class="muted">Rien de sélectionné.</p>';
    if (store.doc.settings.autoDims !== 'none') {
      const info = document.createElement('p');
      info.className = 'muted small';
      info.textContent =
        'Les cotes automatiques suivent les murs. Pour en déplacer ou supprimer une, convertissez-les en cotes manuelles.';
      props.append(info, btns(button('Convertir en cotes manuelles', freezeAutoDims)));
    }
    return;
  }
  if (selection.length > 1) return multiProps(selection);
  const sel = selection[0];
  if (sel.kind === 'wall') {
    const w = store.wall(sel.id);
    if (w) wallProps(w);
  } else if (sel.kind === 'opening') {
    const o = store.opening(sel.id);
    if (o) openingProps(o);
  } else if (sel.kind === 'item') {
    const it = store.item(sel.id);
    if (it) itemProps(it);
  } else if (sel.kind === 'section') {
    const sec = store.section(sel.id);
    if (sec) sectionProps(sec);
  } else if (sel.kind === 'photo') {
    const ph = store.photo(sel.id);
    if (ph) photoProps(ph);
  } else if (sel.kind === 'dim') {
    const d = store.dimension(sel.id);
    if (d) {
      props.append(
        field('Longueur (m)', Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y), () => renderProps()),
        field('Décalage (m)', d.offset, (v) => {
          const n = parseFloat(v);
          if (isFinite(n)) edit(() => (d.offset = n));
        }),
        btns(button('Supprimer', () => plan.deleteSelection(), 'red')),
      );
    }
  } else {
    const r = roomsOf(store).find((x) => x.id === sel.id);
    if (r) roomProps(r);
  }
}

function multiProps(selection: SelItem[]): void {
  const walls = selection
    .filter((s) => s.kind === 'wall')
    .map((s) => store.wall(s.id)!)
    .filter(Boolean);
  const items = selection
    .filter((s) => s.kind === 'item')
    .map((s) => store.item(s.id)!)
    .filter(Boolean);
  const info = document.createElement('p');
  info.className = 'muted';
  const parts = [
    walls.length && `${walls.length} mur${walls.length > 1 ? 's' : ''}`,
    items.length && `${items.length} objet${items.length > 1 ? 's' : ''}`,
    selection.filter((s) => s.kind === 'dim').length && `${selection.filter((s) => s.kind === 'dim').length} cote(s)`,
    selection.filter((s) => s.kind === 'photo').length &&
      `${selection.filter((s) => s.kind === 'photo').length} photo(s)`,
  ].filter(Boolean);
  info.textContent = `${selection.length} éléments : ${parts.join(', ')}`;
  props.append(info);
  const phased = [...walls, ...items];
  if (phased.length) {
    const cur = new Set(phased.map(statusOf));
    props.append(
      field(
        'Phase',
        cur.size === 1 ? [...cur][0] : '',
        (v) => edit(() => phased.forEach((x) => (x.status = v as Status))),
        {
          select: cur.size === 1 ? statusOptions : [['', '— mixte —'], ...statusOptions],
        },
      ),
    );
  }
  if (walls.length) {
    props.append(
      field(
        'Épaisseur (m)',
        walls[0].thickness,
        (v) => {
          const n = positive(v, 0.02);
          if (n !== null) edit(() => walls.forEach((w) => (w.thickness = n)));
        },
        { step: 0.01 },
      ),
      field('Hauteur (m)', walls[0].height, (v) => {
        const n = positive(v, 0.1);
        if (n !== null) edit(() => walls.forEach((w) => (w.height = n)));
      }),
    );
  }
  props.append(transformButtons());
}

function transformButtons(): HTMLElement {
  return btns(
    button('Pivoter 90°', () => act((s) => rotate90(store, s))),
    button('Symétrie ↔', () => act((s) => mirror(store, s, 'x'))),
    button('Symétrie ↕', () => act((s) => mirror(store, s, 'y'))),
    button('Dupliquer', doDuplicate),
    button('Supprimer', () => plan.deleteSelection(), 'red'),
  );
}

function wallProps(w: Wall): void {
  props.append(
    field('Longueur (m)', wallLength(w), (v) => {
      const n = positive(v, 0.05);
      if (n === null) return renderProps();
      edit(() => {
        const d = wallDir(w);
        const nb = { x: w.a.x + d.x * n, y: w.a.y + d.y * n };
        coincident(store.level, w.b).forEach((r) => (r.wall[r.end] = { ...nb }));
        store.level.openings.forEach((o) => {
          const ow = store.wall(o.wallId);
          if (ow) clampOpening(ow, o);
        });
      });
    }),
    field(
      'Angle (°)',
      ((Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI + 360) % 360,
      (v) => {
        const deg = parseFloat(v);
        if (!isFinite(deg)) return renderProps();
        edit(() => {
          const rad = (deg * Math.PI) / 180;
          const L = wallLength(w);
          const round = (n: number) => Math.round(n * 1e4) / 1e4;
          const nb = { x: round(w.a.x + Math.cos(rad) * L), y: round(w.a.y + Math.sin(rad) * L) };
          coincident(store.level, w.b).forEach((r) => (r.wall[r.end] = { ...nb }));
        });
      },
      { step: 5 },
    ),
    field('Phase', statusOf(w), (v) => edit(() => (w.status = v as Status)), { select: statusOptions }),
    field(
      'Épaisseur (m)',
      w.thickness,
      (v) => {
        const n = positive(v, 0.02);
        if (n !== null) edit(() => (w.thickness = n));
      },
      { step: 0.01 },
    ),
    field('Hauteur (m)', w.height, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => (w.height = n));
    }),
    btns(
      button('Inverser le sens', () =>
        edit(() => {
          const L = wallLength(w);
          [w.a, w.b] = [w.b, w.a];
          store.level.openings.filter((o) => o.wallId === w.id).forEach((o) => (o.pos = L - o.pos));
        }),
      ),
      button('Dupliquer', doDuplicate),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

function openingProps(o: Opening): void {
  const w = store.wall(o.wallId);
  if (!w) return;
  props.append(
    field('Type', o.kind, (v) => edit(() => (o.kind = v as Opening['kind'])), {
      select: [
        ['door', 'Porte'],
        ['window', 'Fenêtre'],
      ],
    }),
    field('Largeur (m)', o.width, (v) => {
      const n = positive(v, 0.1);
      if (n !== null)
        edit(() => {
          o.width = n;
          clampOpening(w, o);
        });
    }),
    field('Hauteur (m)', o.height, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => (o.height = n));
    }),
    field('Allège (m)', o.sill, (v) => {
      const n = positive(v, 0);
      if (n !== null) edit(() => (o.sill = n));
    }),
    field('Position (m)', o.pos, (v) => {
      const n = positive(v, 0);
      if (n !== null)
        edit(() => {
          o.pos = n;
          clampOpening(w, o);
        });
    }),
    btns(button('Supprimer', () => plan.deleteSelection(), 'red')),
  );
}

function itemProps(it: Item): void {
  const e = catalogEntry(it.type);
  const title = document.createElement('p');
  title.innerHTML = `<strong>${esc(e.label)}</strong>`;
  props.append(
    title,
    field('Largeur (m)', it.w, (v) => {
      const n = positive(v, 0.02);
      if (n !== null) edit(() => (it.w = n));
    }),
    field('Profondeur (m)', it.d, (v) => {
      const n = positive(v, 0.02);
      if (n !== null) edit(() => (it.d = n));
    }),
    field('Hauteur (m)', it.h, (v) => {
      const n = positive(v, 0.01);
      if (n !== null) edit(() => (it.h = n));
    }),
    field('Hauteur de pose (m)', it.elev, (v) => {
      const n = positive(v, 0);
      if (n !== null) edit(() => (it.elev = n));
    }),
    field(
      'Rotation (°)',
      it.rot,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n)) edit(() => (it.rot = ((n % 360) + 360) % 360));
      },
      { step: 15 },
    ),
    field('Phase', statusOf(it), (v) => edit(() => (it.status = v as Status)), { select: statusOptions }),
    field('Couleur', it.color ?? e.color, (v) => edit(() => (it.color = v)), { color: true }),
    transformButtons(),
  );
}

function roomProps(r: Room): void {
  const row = (k: string, v: string) => `<div class="stat"><span>${k}</span><span>${v}</span></div>`;
  props.append(
    field('Nom', r.name, (v) => edit(() => styleRoom(store, r, { name: v })), { text: true }),
    field('Sol', r.style?.floor ?? '', (v) => edit(() => styleRoom(store, r, { floor: v || undefined })), {
      select: [['', '— non défini —'], ...FLOORS.map((f) => [f.id, f.label])],
    }),
  );
  const paintLabel = document.createElement('p');
  paintLabel.className = 'muted small';
  paintLabel.textContent = 'Peinture des murs (3D)';
  const sw = document.createElement('div');
  sw.className = 'swatches';
  for (const [c, name] of PAINTS) {
    const b = button('', () => edit(() => styleRoom(store, r, { wallColor: c })));
    b.style.background = c;
    b.title = name;
    if (r.style?.wallColor === c) b.classList.add('active');
    sw.append(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.title = 'Autre couleur';
  custom.value = r.style?.wallColor ?? '#e9e6df';
  custom.addEventListener('change', () => edit(() => styleRoom(store, r, { wallColor: custom.value })));
  sw.append(custom);
  const info = document.createElement('div');
  info.innerHTML =
    row('Surface au sol', `${fmt(r.area)} m²`) +
    row('Périmètre', `${fmt(r.perimeter)} m`) +
    row('Surface des murs', `${fmt(r.wallArea)} m²`);
  const rooms = roomsOf(store);
  const ri = rooms.findIndex((x) => x.id === r.id);
  const mine = store.level.photos.filter((ph) => roomAt(rooms, ph.p) === r);
  const ph = document.createElement('h4');
  ph.textContent = mine.length ? `Photos (${mine.length})` : 'Photos';
  props.append(
    paintLabel,
    sw,
    info,
    btns(
      button('Élévations des murs', () => {
        const e = elevationEntries(store.doc, store.level, rooms).find((x) => x.room === ri);
        if (!e) return;
        elevTarget = e.target;
        setView('elev');
      }),
    ),
    ph,
  );
  if (mine.length) props.append(photoGrid(mine));
  props.append(
    btns(
      button('Ajouter des photos…', () => {
        // repère placé sous le nom de la pièce
        const p = { x: r.label.x, y: r.label.y + 0.6 };
        pickPhotos({ kind: 'add', at: pointInPoly(p, r.inner) ? p : { ...r.label } });
      }),
    ),
  );
}

function sectionProps(sec: Section): void {
  const title = document.createElement('p');
  title.innerHTML = `<strong>Coupe ${esc(sec.name)}-${esc(sec.name)}</strong>`;
  const info = document.createElement('p');
  info.className = 'muted small';
  info.textContent = `Trait de ${fmt(Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y))} m, commun à tous les niveaux ; on regarde dans le sens des flèches.`;
  props.append(
    title,
    info,
    field('Nom', sec.name, (v) => v.trim() && edit(() => (sec.name = v.trim().slice(0, 3).toUpperCase())), {
      text: true,
    }),
    btns(
      button('Voir la coupe', () => showSection(sec.id)),
      button('Inverser le sens', () => edit(() => ([sec.a, sec.b] = [sec.b, sec.a]))),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

function photoProps(ph: Photo): void {
  const nums = photoNumbers(store.doc);
  const rooms = roomsOf(store);
  const r = roomAt(rooms, ph.p);
  const title = document.createElement('p');
  title.innerHTML = `<strong>Photo ${nums.get(ph.id) ?? ''}</strong>${r ? ` — ${esc(r.name || `Pièce ${rooms.indexOf(r) + 1}`)}` : ''}`;
  const img = document.createElement('img');
  img.className = 'photo-preview';
  img.alt = '';
  img.title = 'Agrandir';
  const t = thumbOf(ph.imageId);
  if (t) img.src = t;
  img.addEventListener('click', () => openPhoto(ph.id));
  const capLabel = document.createElement('span');
  capLabel.className = 'muted small';
  capLabel.textContent = 'Légende (constat, défaut, travaux prévus…)';
  const cap = document.createElement('textarea');
  cap.value = ph.caption;
  cap.addEventListener('change', () => edit(() => (ph.caption = cap.value.trim())));
  props.append(
    title,
    img,
    capLabel,
    cap,
    field('Date de prise de vue', ph.date ?? '', (v) => edit(() => (ph.date = v || undefined)), { date: true }),
    field(
      'Direction (°)',
      ph.dir ?? '',
      (v) => {
        const n = parseFloat(v);
        edit(() => (ph.dir = isFinite(n) ? ((n % 360) + 360) % 360 : undefined));
      },
      { step: 15 },
    ),
    btns(
      button('Agrandir', () => openPhoto(ph.id)),
      button('Remplacer…', () => pickPhotos({ kind: 'replace', id: ph.id }, false)),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

/** Convertit les cotes automatiques du niveau en cotes manuelles (modifiables une à une). */
function freezeAutoDims(): void {
  const level = store.level;
  const res = autoDimensions(level, roomsOf(store), store.doc.settings.autoDims);
  edit(() => {
    level.dimensions.push(...res.dims.map((d) => ({ ...d, id: uid(), a: { ...d.a }, b: { ...d.b } })));
    store.doc.settings.autoDims = 'none';
  });
}

/** Pièce contenant un point (la plus petite, pour les pièces imbriquées). */
function roomAt(rooms: Room[], p: Pt): Room | undefined {
  let best: Room | undefined;
  for (const r of rooms) if (pointInPoly(p, r.poly) && (!best || r.area < best.area)) best = r;
  return best;
}

// ---------- photos ----------
const photoFile = $<HTMLInputElement>('photo-file');
let photoMode: { kind: 'add'; at: Pt } | { kind: 'replace'; id: string } | null = null;

function pickPhotos(mode: NonNullable<typeof photoMode>, multiple = true): void {
  photoMode = mode;
  photoFile.multiple = multiple;
  photoFile.click();
}
plan.onPhoto = (p) => pickPhotos({ kind: 'add', at: p });
$('photos-add').addEventListener('click', () => plan.setTool('photo'));

photoFile.addEventListener('change', async () => {
  const files = Array.from(photoFile.files ?? []);
  photoFile.value = '';
  const mode = photoMode;
  photoMode = null;
  if (!files.length || !mode) return;
  const read: PhotoFile[] = [];
  for (const f of files) {
    try {
      read.push(await readPhoto(f));
    } catch {
      /* fichier ignoré */
    }
  }
  if (!read.length) {
    alert('Ces fichiers ne sont pas des images lisibles par le navigateur (formats acceptés : JPEG, PNG, WebP…).');
    return;
  }
  if (mode.kind === 'replace') {
    const ph = store.photo(mode.id);
    if (!ph) return;
    edit(() => {
      ph.imageId = addImage(read[0].dataUrl);
      if (read[0].date) ph.date = read[0].date;
    });
    return;
  }
  store.checkpoint();
  // plusieurs photos au même endroit : repères alignés
  const ids = read.map(
    (r, i) => store.addPhoto({ x: mode.at.x + i * 0.45, y: mode.at.y }, addImage(r.dataUrl), { date: r.date }).id,
  );
  store.emit();
  plan.setTool('select');
  plan.select({ kind: 'photo', id: ids[0] });
  $<HTMLDetailsElement>('photos-panel').open = true;
});

/** Vignettes (480 px) calculées une fois par image : l'image entière est trop lourde à réafficher. */
const thumbs3 = new Map<string, string>();
const pendingThumbs = new Set<string>();
function thumbOf(imageId: string): string | undefined {
  const t = thumbs3.get(imageId);
  if (t) return t;
  const src = store.images[imageId];
  if (!src || pendingThumbs.has(imageId)) return undefined;
  pendingThumbs.add(imageId);
  loadImage(src)
    .then((img) => {
      const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      thumbs3.set(imageId, c.toDataURL('image/jpeg', 0.8));
      photosSig = '';
      refresh();
    })
    .catch(() => {})
    .finally(() => pendingThumbs.delete(imageId));
  return undefined;
}

function photoGrid(list: Photo[]): HTMLElement {
  const nums = photoNumbers(store.doc);
  const grid = document.createElement('div');
  grid.className = 'photos';
  for (const ph of list) {
    const b = document.createElement('button');
    b.title = `${ph.caption || `Photo ${nums.get(ph.id)}`} — double-clic pour agrandir`;
    const t = thumbOf(ph.imageId);
    if (t) {
      const img = document.createElement('img');
      img.src = t;
      img.alt = '';
      b.append(img);
    }
    const n = document.createElement('span');
    n.className = 'num';
    n.textContent = String(nums.get(ph.id) ?? '');
    b.append(n);
    b.classList.toggle('active', plan.isSelected('photo', ph.id));
    b.addEventListener('click', () => plan.select({ kind: 'photo', id: ph.id }));
    b.addEventListener('dblclick', () => openPhoto(ph.id));
    grid.append(b);
  }
  return grid;
}

let photosSig = '';
function renderPhotos(): void {
  const level = store.level;
  const rooms = roomsOf(store);
  const groups = new Map<string, Photo[]>();
  for (const ph of level.photos) {
    const r = roomAt(rooms, ph.p);
    const name = r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : 'Hors pièce';
    groups.set(name, [...(groups.get(name) ?? []), ph]);
  }
  const sig = JSON.stringify([
    [...groups].map(([n, l]) => [n, l.map((p) => p.id + p.caption + p.imageId)]),
    plan.selection,
    level.id,
    thumbs3.size,
    level.photos.filter((ph) => store.images[ph.imageId]).length,
  ]);
  if (sig === photosSig) return;
  photosSig = sig;
  $('photos-count').textContent = level.photos.length ? `(${level.photos.length})` : '';
  const box = $('photos');
  box.replaceChildren();
  for (const [name, list] of groups) {
    const h = document.createElement('h4');
    h.textContent = name;
    box.append(h, photoGrid(list));
  }
}

// visionneuse
const photoDlg = $<HTMLDialogElement>('photodlg');
let viewer: { ids: string[]; i: number } | null = null;
function openPhoto(id: string): void {
  const ids = store.level.photos.map((p) => p.id);
  viewer = { ids, i: Math.max(0, ids.indexOf(id)) };
  showPhoto();
  if (!photoDlg.open) photoDlg.showModal();
}
function showPhoto(): void {
  if (!viewer) return;
  const ph = store.photo(viewer.ids[viewer.i]);
  if (!ph) return;
  const rooms = roomsOf(store);
  const r = roomAt(rooms, ph.p);
  const date = ph.date ? new Date(`${ph.date}T12:00:00`).toLocaleDateString('fr-FR') : '';
  $<HTMLImageElement>('photo-img').src = store.images[ph.imageId] ?? '';
  $('photo-title').textContent = [
    `Photo ${photoNumbers(store.doc).get(ph.id)}`,
    r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : '',
    date,
  ]
    .filter(Boolean)
    .join(' — ');
  $('photo-caption').textContent = ph.caption;
  $<HTMLButtonElement>('photo-prev').disabled = viewer.i <= 0;
  $<HTMLButtonElement>('photo-next').disabled = viewer.i >= viewer.ids.length - 1;
}
const stepPhoto = (d: number) => {
  if (!viewer) return;
  viewer.i = Math.min(viewer.ids.length - 1, Math.max(0, viewer.i + d));
  showPhoto();
  plan.select({ kind: 'photo', id: viewer.ids[viewer.i] });
};
$('photo-prev').addEventListener('click', () => stepPhoto(-1));
$('photo-next').addEventListener('click', () => stepPhoto(1));
$('photo-close').addEventListener('click', () => photoDlg.close());
photoDlg.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') stepPhoto(-1);
  else if (e.key === 'ArrowRight') stepPhoto(1);
});
photoDlg.addEventListener('click', (e) => e.target === photoDlg && photoDlg.close());

// ---------- coupes et élévations ----------
const elevPane = new ElevPane($<HTMLCanvasElement>('elev'));
const elevSel = $<HTMLSelectElement>('elev-target');
let elevTarget: ElevTarget | null = null;
let elevEntries: ElevEntry[] = [];
let elevCurrent: ElevEntry | undefined;
let elevSig = '';

function refreshElev(): void {
  if (view !== 'elev') {
    if (plan.focus) {
      plan.focus = null;
      plan.invalidate();
    }
    return;
  }
  const level = store.level;
  const rooms = roomsOf(store);
  elevEntries = elevationEntries(store.doc, level, rooms);
  elevCurrent = findEntry(elevEntries, elevTarget, rooms) ?? elevEntries[0];
  elevTarget = elevCurrent?.target ?? null;
  const sig = elevEntries.map((e) => `${e.key}|${e.label}|${e.group}`).join('/');
  if (sig !== elevSig) {
    elevSig = sig;
    elevSel.replaceChildren();
    let group: HTMLOptGroupElement | null = null;
    let gkey = '';
    for (const e of elevEntries) {
      const k = e.room !== undefined ? `r${e.room}` : e.group;
      if (!group || k !== gkey) {
        group = document.createElement('optgroup');
        group.label = e.group;
        gkey = k;
        elevSel.append(group);
      }
      group.append(new Option(e.label, e.key));
    }
  }
  elevSel.value = elevCurrent?.key ?? '';
  elevSel.disabled = !elevEntries.length;
  const i = elevCurrent ? elevEntries.indexOf(elevCurrent) : -1;
  $<HTMLButtonElement>('elev-prev').disabled = i <= 0;
  $<HTMLButtonElement>('elev-next').disabled = i < 0 || i >= elevEntries.length - 1;
  const d = elevCurrent ? buildDrawing(store.doc, elevCurrent, level, rooms, (l) => roomsFor(l, store.version)) : null;
  elevPane.set(d);
  $('elev-empty').hidden = !!d;
  const pdf = $<HTMLButtonElement>('elev-pdf');
  pdf.disabled = !d;
  pdf.textContent =
    elevCurrent?.room !== undefined
      ? 'PDF de la pièce'
      : elevCurrent?.target.kind === 'facade'
        ? 'PDF des façades'
        : 'PDF des coupes';
  $<HTMLButtonElement>('elev-png').disabled = !d;
  plan.focus = d?.focus && (!d.focus.levelId || d.focus.levelId === level.id) ? d.focus : null;
  plan.invalidate();
}

/** Le volet suit la sélection : pièce, mur, ouverture, meuble ou coupe. */
function followSelection(): void {
  if (view !== 'elev') return;
  const sel = plan.sel;
  if (!sel) return;
  const rooms = roomsOf(store);
  const entries = elevationEntries(store.doc, store.level, rooms);
  const cur = findEntry(entries, elevTarget, rooms);
  let pick: ElevEntry | undefined;
  if (sel.kind === 'section') pick = entries.find((e) => e.key === `section:${sel.id}`);
  else if (sel.kind === 'room') {
    const ri = rooms.findIndex((r) => r.id === sel.id);
    pick = cur?.room === ri ? cur : entries.find((e) => e.room === ri);
  } else if (sel.kind === 'wall' || sel.kind === 'opening') {
    const wid = sel.kind === 'wall' ? sel.id : store.opening(sel.id)?.wallId;
    const cands = entries.filter(
      (e) => e.room !== undefined && wid && rooms[e.room].sides[e.side!].wallIds.includes(wid),
    );
    pick = cands.find((e) => e.room === cur?.room) ?? cands[0];
  } else if (sel.kind === 'item') {
    const it = store.item(sel.id);
    const m = it && sideOfItem(rooms, it);
    if (m) pick = entries.find((e) => e.room === m.room && e.side === m.side);
  }
  if (pick && pick.key !== cur?.key) {
    elevTarget = pick.target;
    refreshElev();
  }
}

function showSection(id: string): void {
  elevTarget = { kind: 'section', id };
  if (view === 'elev') refreshElev();
  else setView('elev');
}
plan.onSection = (s) => showSection(s.id);

elevSel.addEventListener('change', () => {
  elevTarget = elevEntries.find((e) => e.key === elevSel.value)?.target ?? null;
  refreshElev();
});
const stepElev = (d: number) => {
  const i = elevCurrent ? elevEntries.indexOf(elevCurrent) : -1;
  const e = elevEntries[i + d];
  if (!e) return;
  elevTarget = e.target;
  refreshElev();
};
$('elev-prev').addEventListener('click', () => stepElev(-1));
$('elev-next').addEventListener('click', () => stepElev(1));
$('elev-new').addEventListener('click', () => plan.setTool('section'));
const slug = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'vue';
$('elev-png').addEventListener('click', () => {
  const d = elevPane.drawing;
  if (d) download(`${slug(d.title)}.png`, elevPane.png());
});
$('elev-pdf').addEventListener('click', () => {
  const e = elevCurrent;
  if (!e) return;
  const level = store.level;
  const rooms = roomsOf(store);
  let views: ElevDrawing[] = [];
  let title: string;
  if (e.room !== undefined) {
    const r = rooms[e.room];
    views = r.sides
      .map((_, si) => wallElevation(store.doc, level, rooms, e.room!, si))
      .filter((d): d is ElevDrawing => !!d);
    title = `Élévations — ${r.name || `Pièce ${e.room + 1}`}`;
  } else if (e.target.kind === 'facade') {
    views = [0, 1, 2, 3]
      .map((i) => facadeDrawing(store.doc, i, level.id, (l) => roomsFor(l, store.version)))
      .filter((d): d is ElevDrawing => !!d);
    title = 'Façades';
  } else {
    views = store.doc.sections.map((s) => sectionDrawing(store.doc, s, (l) => roomsFor(l, store.version)));
    title = 'Coupes';
  }
  const err = exportPdf([], {
    title,
    north: store.doc.settings.north,
    levelNames: false,
    scale: 0,
    format: 'a4',
    dims: 'walls',
    views: [{ title, drawings: views }],
  });
  if (err) alert(err);
});

// ---------- niveaux ----------
function renderLevels(): void {
  const list = $('levels');
  list.replaceChildren();
  for (const l of [...sortedLevels(store.doc)].reverse()) {
    const b = document.createElement('button');
    b.innerHTML = `<span>${esc(l.name)}</span><span>${l.elevation >= 0 ? '+' : ''}${fmt(l.elevation)} m</span>`;
    b.classList.toggle('active', l.id === store.level.id);
    b.addEventListener('click', () => {
      if (l.id === store.level.id) return;
      plan.select(null);
      store.setLevel(l.id);
    });
    list.append(b);
  }
  const l = store.level;
  const lp = $('level-props');
  lp.replaceChildren(
    field('Nom', l.name, (v) => v.trim() && edit(() => (l.name = v.trim())), { text: true }),
    field('Altitude du sol (m)', l.elevation, (v) => {
      const n = parseFloat(v);
      if (isFinite(n)) edit(() => (l.elevation = n));
    }),
    field('Hauteur sous plafond (m)', l.height, (v) => {
      const n = positive(v, 1);
      if (n === null) return;
      edit(() => {
        // les murs qui avaient la hauteur du niveau la suivent
        l.walls.forEach((w) => Math.abs(w.height - l.height) < 1e-6 && (w.height = n));
        l.height = n;
      });
    }),
  );
  if (store.doc.levels.length > 1) {
    lp.append(
      btns(
        button(
          'Supprimer ce niveau',
          () => {
            if (!confirm(`Supprimer le niveau « ${l.name} » et tout son contenu ? (annulable avec Ctrl+Z)`)) return;
            plan.select(null);
            edit(() => store.removeLevel(l.id));
          },
          'red',
        ),
      ),
    );
  }
  $('level-badge').textContent =
    store.doc.levels.length > 1 ? `${l.name} (${l.elevation >= 0 ? '+' : ''}${fmt(l.elevation)} m)` : '';
  $('level-badge').hidden = store.doc.levels.length < 2;
}
const nextLevelName = () => {
  const n = store.doc.levels.length;
  return n === 1 ? '1er étage' : `${n}e étage`;
};
$('level-add').addEventListener('click', () => {
  plan.select(null);
  edit(() => store.addLevel(nextLevelName()));
});
$('level-copy').addEventListener('click', () => {
  plan.select(null);
  const from = store.level;
  edit(() => store.addLevel(nextLevelName(), from));
});

// ---------- bibliothèque ----------
function paintShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], lw: number): void {
  ctx.lineWidth = lw;
  ctx.strokeStyle = '#2b2f38';
  for (const s of shapes) {
    if (s.t === 'text') continue;
    ctx.beginPath();
    if (s.t === 'circle') ctx.arc(s.c.x, s.c.y, s.r, 0, Math.PI * 2);
    else s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (s.t === 'poly') ctx.closePath();
    const fill = s.t === 'line' ? 'none' : (s.fill ?? 'none');
    if (fill !== 'none') {
      ctx.fillStyle = fill === 'ink' ? '#2b2f38' : '#ffffff';
      ctx.fill();
    }
    ctx.stroke();
  }
}

const thumbs = new Map<string, string>();
function thumb(type: string): string {
  let url = thumbs.get(type);
  if (url) return url;
  const e = catalogEntry(type);
  const c = document.createElement('canvas');
  c.width = c.height = 80;
  const ctx = c.getContext('2d')!;
  const k = 64 / Math.max(e.w, e.d);
  ctx.translate(40, 40);
  ctx.scale(k, k);
  paintShapes(ctx, symbol(e.type, e.w, e.d), 2 / k);
  url = c.toDataURL();
  thumbs.set(type, url);
  return url;
}

function renderLibrary(): void {
  const q = $<HTMLInputElement>('lib-search').value.trim().toLowerCase();
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lib = $('library');
  lib.replaceChildren();
  for (const cat of CATEGORIES) {
    const entries = CATALOG.filter(
      (e) => e.cat === cat && (!q || norm(e.label).includes(norm(q)) || norm(cat).includes(norm(q))),
    );
    if (!entries.length) continue;
    const h = document.createElement('h4');
    h.textContent = cat;
    const grid = document.createElement('div');
    grid.className = 'lib';
    for (const e of entries) {
      const b = document.createElement('button');
      b.title = `${e.label} — ${fmt(e.w)} × ${fmt(e.d)} m`;
      b.innerHTML = `<img src="${thumb(e.type)}" width="40" height="40" alt="" /><span>${esc(e.label)}</span>`;
      b.classList.toggle('active', plan.tool === 'item' && plan.itemType === e.type);
      b.addEventListener('click', () => plan.setItemType(e.type));
      grid.append(b);
    }
    lib.append(h, grid);
  }
}
$('lib-search').addEventListener('input', renderLibrary);

// ---------- plan de fond ----------
$('bg-import').addEventListener('click', () => $<HTMLInputElement>('bg-file').click());
$<HTMLInputElement>('bg-file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    const src = reader.result as string;
    const img = new Image();
    img.onload = () => {
      const id = addImage(src);
      // échelle provisoire : l'image fait 10 m de large, à calibrer ensuite
      const mpp = 10 / img.naturalWidth;
      edit(() => {
        store.level.background = {
          imageId: id,
          x: 0,
          y: 0,
          mpp,
          pw: img.naturalWidth,
          ph: img.naturalHeight,
          opacity: 0.5,
        };
      });
      plan.fit();
      plan.setTool('calibrate');
    };
    img.src = src;
  };
  reader.readAsDataURL(f);
});

plan.onCalibrate = (a, b) => {
  const bg = store.level.background;
  if (!bg) return;
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  if (measured < 1e-6) return;
  const answer = prompt('Distance réelle entre les deux points (en mètres) :', fmt(measured));
  const real = answer ? parseFloat(answer.replace(',', '.')) : NaN;
  if (!isFinite(real) || real <= 0) return;
  const f = real / measured;
  edit(() => {
    // le premier point reste fixe
    bg.x = a.x - (a.x - bg.x) * f;
    bg.y = a.y - (a.y - bg.y) * f;
    bg.mpp *= f;
  });
};

function renderBackground(): void {
  const bp = $('bg-props');
  bp.replaceChildren();
  const bg = store.level.background;
  if (!bg) return;
  bp.append(
    field(
      'Opacité',
      bg.opacity,
      (v) => {
        bg.opacity = parseFloat(v);
        store.emit();
      },
      { range: [0.05, 1, 0.05], live: true },
    ),
    field(
      'Largeur réelle (m)',
      bg.pw * bg.mpp,
      (v) => {
        const n = positive(v, 0.1);
        if (n !== null) edit(() => (bg.mpp = n / bg.pw));
      },
      { step: 0.1 },
    ),
    btns(
      button('Calibrer', () => plan.setTool('calibrate')),
      button('Déplacer', () => plan.setTool('bgmove')),
      button('Retirer', () => edit(() => (store.level.background = undefined)), 'red'),
    ),
  );
}

// ---------- rendu 3D ----------
function renderRenderProps(): void {
  const s = store.doc.settings;
  const set = (fn: () => void) => {
    fn();
    store.emit();
  };
  const [mm, dd] = s.date.split('-');
  const hour = field(
    `Heure : ${hourLabel(s.hour)}`,
    s.hour,
    (v) => {
      set(() => (s.hour = parseFloat(v)));
      hour.firstChild!.textContent = `Heure : ${hourLabel(s.hour)}`;
    },
    { range: [4, 22, 0.25], live: true },
  );
  $('render-props').replaceChildren(
    field('Affichage', s.render, (v) => set(() => (s.render = v as 'phases' | 'final')), {
      select: [
        ['phases', 'Phases des travaux'],
        ['final', 'Après travaux'],
      ],
    }),
    checkbox('Tous les niveaux', s.showAllLevels, (v) => set(() => (s.showAllLevels = v))),
    field(
      'Nord (°)',
      s.north,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n)) set(() => (s.north = ((n % 360) + 360) % 360));
      },
      { step: 5 },
    ),
    field(
      'Latitude (°)',
      s.latitude,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n) && Math.abs(n) <= 90) set(() => (s.latitude = n));
      },
      { step: 0.5 },
    ),
    field('Date', `2026-${mm}-${dd}`, (v) => v && set(() => (s.date = v.slice(5))), { date: true }),
    hour,
  );
}
const hourLabel = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

// ---------- métré ----------
function renderSummary(): void {
  const level = store.level;
  const s = summary(level);
  const rooms = roomsOf(store);
  const row = (k: string, v: string) => `<div class="stat"><span>${k}</span><span>${v}</span></div>`;
  const total = rooms.reduce((a, r) => a + r.area, 0);

  let html = '';
  if (rooms.length) {
    html += rooms.map((r, i) => row(esc(r.name || `Pièce ${i + 1}`), `${fmt(r.area)} m²`)).join('');
    html += row('<strong>Surface du niveau</strong>', `<strong>${fmt(total)} m²</strong>`);
  }
  if (store.doc.levels.length > 1) {
    const all = store.doc.levels.reduce((a, l) => a + roomsFor(l, store.version).reduce((b, r) => b + r.area, 0), 0);
    html += row('<strong>Surface totale (tous niveaux)</strong>', `<strong>${fmt(all)} m²</strong>`);
  }
  if (html) html += '<div style="height:10px"></div>';
  html +=
    row('Murs', String(s.walls)) +
    row('Portes', String(s.doors)) +
    row('Fenêtres', String(s.windows)) +
    row('Meubles et équipements', String(s.items)) +
    row('Longueur de murs', `${fmt(s.length)} m`) +
    row('Surface à peindre (2 faces)', `${fmt(s.netFace * 2)} m²`);

  if (s.phase.demolish.length || s.phase.new.length) {
    html += '<h4>Phases</h4>';
    for (const st of ['demolish', 'new'] as Status[]) {
      const p = s.phase[st];
      if (p.length) html += row(STATUS_LABELS[st], `${fmt(p.length)} m · ${fmt(p.face)} m²`);
    }
  }
  // équipements par type (utile pour le chiffrage : prises, radiateurs…)
  const counts = new Map<string, number>();
  for (const it of level.items) counts.set(it.type, (counts.get(it.type) ?? 0) + 1);
  if (counts.size) {
    html += '<h4>Équipements</h4>';
    html += [...counts.entries()]
      .sort((a, b) => catalogEntry(a[0]).cat.localeCompare(catalogEntry(b[0]).cat))
      .map(([t, n]) => row(esc(catalogEntry(t).label), String(n)))
      .join('');
  }
  $('summary').innerHTML = html;
}

function refresh(): void {
  // ne pas reconstruire un panneau pendant la saisie dans un de ses champs
  const busy = (el: HTMLElement) => el.contains(document.activeElement) && document.activeElement !== document.body;
  if (!busy(props)) renderProps();
  if (!busy($('level-props'))) renderLevels();
  if (!busy($('bg-props'))) renderBackground();
  if (!busy($('render-props'))) renderRenderProps();
  renderSummary();
  renderPhotos();
  renderShots();
  refreshElev();
  autoSel.value = store.doc.settings.autoDims;
  ($('undo') as HTMLButtonElement).disabled = !store.canUndo;
  ($('redo') as HTMLButtonElement).disabled = !store.canRedo;
}
// initialisation, une fois tout défini
store.subscribe(refresh);
plan.onSelect = () => {
  renderProps();
  renderPhotos();
  followSelection();
};
plan.setTool('select');
setView('split');
refresh();
updateTitle();
desktop?.ready();
