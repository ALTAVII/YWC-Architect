import { CATALOG, CATEGORIES, Shape, catalogEntry, symbol } from './catalog';
import { FLOORS, PAINTS } from './materials';
import {
  Item,
  Opening,
  STATUS_LABELS,
  Status,
  Store,
  Wall,
  clampOpening,
  coincident,
  normalize,
  sortedLevels,
  statusOf,
  summary,
  uid,
  wallDir,
  wallLength,
} from './model';
import { Clip, SelItem, copy, mirror, paste, removeSelection, rotate90 } from './ops';
import { SCALES, autoScale, exportPdf } from './pdf';
import { Plan2D, Tool } from './plan2d';
import { Room, roomsFor, roomsOf, styleRoom } from './rooms';
import { View3D } from './view3d';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const STORAGE_KEY = 'ywc-architect:project';

const store = new Store();
const plan = new Plan2D($<HTMLCanvasElement>('plan'), store);
const view3d = new View3D($('pane3d'), store);

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number, d = 2) => n.toFixed(d);

// ---------- restauration / sauvegarde auto ----------
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const raw = JSON.parse(saved);
    store.doc = normalize(raw);
    store.images = raw.images ?? {};
    store.levelId = sortedLevels(store.doc)[0].id;
  }
} catch {
  /* stockage indisponible */
}
let warnedStorage = false;
store.subscribe(() => {
  try {
    localStorage.setItem(STORAGE_KEY, store.serialize());
  } catch {
    // quota dépassé (souvent à cause d'une image de fond) : on garde au moins le plan
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store.doc));
    } catch {
      /* ignore */
    }
    if (!warnedStorage) {
      warnedStorage = true;
      console.warn("Sauvegarde automatique partielle : l'image de fond est trop lourde. Utilisez « Enregistrer ».");
    }
  }
});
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
  dimension: 'Cote : clic sur 2 points (les faces des murs sont accrochées), puis clic pour placer la ligne de cote · Échap : annuler',
  item: "Clic : poser l'objet (les objets muraux se plaquent contre les murs) · R : tourner de 90° · Échap : terminer",
  erase: 'Cliquez sur un élément pour le supprimer',
  calibrate: "Calibrage : cliquez deux points dont vous connaissez la distance réelle sur l'image",
  bgmove: "Glissez pour déplacer l'image de fond · Échap : terminer",
};

plan.onTool = (t) => {
  document.querySelectorAll<HTMLButtonElement>('#tools button').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  $('hint').textContent = t === 'item' ? `${catalogEntry(plan.itemType).label} — ${hints.item}` : hints[t];
  renderLibrary();
};
document.querySelectorAll<HTMLButtonElement>('#tools button').forEach((b) =>
  b.addEventListener('click', () => plan.setTool(b.dataset.tool as Tool)),
);

function setView(v: string): void {
  $('main').className = v === 'split' ? 'split' : `v${v}`;
  document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
}
document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) =>
  b.addEventListener('click', () => setView(b.dataset.view!)),
);
setView('split');

$<HTMLSelectElement>('grid').addEventListener('change', (e) => {
  plan.gridStep = parseFloat((e.target as HTMLSelectElement).value);
  plan.invalidate();
});
$('magnet').addEventListener('click', () => {
  plan.magnet = !plan.magnet;
  $('magnet').classList.toggle('active', plan.magnet);
});

$('undo').addEventListener('click', () => store.undo());
$('redo').addEventListener('click', () => store.redo());
$('fit').addEventListener('click', () => {
  plan.fit();
  view3d.fit();
});
$('new').addEventListener('click', () => {
  const empty = store.doc.levels.every((l) => !l.walls.length && !l.items.length);
  if (empty || confirm('Effacer tout le projet ? (annulable avec Ctrl+Z)')) {
    plan.select(null);
    store.load({});
  }
});

function download(name: string, href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
$('save').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([store.serialize()], { type: 'application/json' }));
  download('projet.json', url);
  URL.revokeObjectURL(url);
});
$('png').addEventListener('click', () => download('plan.png', plan.png()));
$('open').addEventListener('click', () => $<HTMLInputElement>('file').click());
$<HTMLInputElement>('file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (!f) return;
  try {
    const raw = JSON.parse(await f.text());
    if (!Array.isArray(raw.levels) && !Array.isArray(raw.walls)) throw new Error('format');
    plan.select(null);
    store.load(raw, raw.images ?? {});
    plan.fit();
    view3d.fit();
  } catch {
    alert('Fichier de projet invalide.');
  }
  input.value = '';
});

// ---------- vue 3D ----------
view3d.onMode = (m) => {
  document.querySelectorAll<HTMLButtonElement>('#cam button').forEach((b) => b.classList.toggle('active', b.dataset.cam === (m === 'walk' ? 'walk' : 'orbit')));
  $('walk-hint').hidden = m !== 'walk';
};
document.querySelectorAll<HTMLButtonElement>('#cam button').forEach((b) =>
  b.addEventListener('click', () => {
    const c = b.dataset.cam;
    if (c === 'walk') view3d.setMode('walk');
    else if (c === 'top') view3d.top();
    else view3d.fit();
  }),
);

// ---------- export PDF ----------
const pdfDlg = $<HTMLDialogElement>('pdfdlg');
const pdfScale = $<HTMLSelectElement>('pdf-scale');
const pdfFormat = $<HTMLSelectElement>('pdf-format');
const pdfLevels = $<HTMLSelectElement>('pdf-levels');
const pdfError = $('pdf-error');

const pdfPageLevels = () =>
  pdfLevels.value === 'all' ? sortedLevels(store.doc).filter((l) => l.walls.length || l.items.length) : [store.level];

function fillScales(): void {
  const auto = autoScale(pdfPageLevels(), pdfFormat.value as 'a4' | 'a3');
  const keep = pdfScale.value;
  pdfScale.replaceChildren(new Option(auto ? `Auto (1/${auto})` : 'Auto (trop grand)', '0'));
  for (const s of SCALES) pdfScale.add(new Option(`1/${s}`, String(s)));
  pdfScale.value = keep && Array.from(pdfScale.options).some((o) => o.value === keep) ? keep : '0';
}
pdfFormat.addEventListener('change', fillScales);
pdfLevels.addEventListener('change', fillScales);

$('pdf').addEventListener('click', () => {
  if (!store.level.walls.length && !store.level.items.length) return alert('Le niveau courant est vide.');
  $('pdf-levels-row').hidden = store.doc.levels.length < 2;
  if (store.doc.levels.length < 2) pdfLevels.value = 'current';
  pdfError.hidden = true;
  fillScales();
  pdfDlg.showModal();
});
$('pdf-go').addEventListener('click', (e) => {
  e.preventDefault();
  const levels = pdfPageLevels();
  const err = exportPdf(
    levels.map((level) => ({ level, rooms: roomsFor(level, store.version) })),
    {
      title: $<HTMLInputElement>('pdf-title').value.trim(),
      scale: parseInt(pdfScale.value, 10),
      format: pdfFormat.value as 'a4' | 'a3',
      wallDims: $<HTMLInputElement>('pdf-dims').checked,
      north: store.doc.settings.north,
      levelNames: store.doc.levels.length > 1,
    },
  );
  if (err) {
    pdfError.textContent = err;
    pdfError.hidden = false;
  } else {
    pdfDlg.close();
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
  if (view3d.capturesKeys) return;
  const el = e.target as HTMLElement;
  if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
  plan.modifiers(e);
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') e.shiftKey ? store.redo() : store.undo();
    else if (k === 'y') store.redo();
    else if (k === 'c') doCopy();
    else if (k === 'x') {
      if (doCopy()) act((s) => removeSelection(store, s));
    } else if (k === 'v') doPaste();
    else if (k === 'd') doDuplicate();
    else if (k === 'a') plan.selectAll();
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
  const map: Record<string, Tool> = { v: 'select', w: 'wall', d: 'door', f: 'window', c: 'dimension', e: 'erase' };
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
  const walls = selection.filter((s) => s.kind === 'wall').map((s) => store.wall(s.id)!).filter(Boolean);
  const items = selection.filter((s) => s.kind === 'item').map((s) => store.item(s.id)!).filter(Boolean);
  const info = document.createElement('p');
  info.className = 'muted';
  const parts = [
    walls.length && `${walls.length} mur${walls.length > 1 ? 's' : ''}`,
    items.length && `${items.length} objet${items.length > 1 ? 's' : ''}`,
    selection.filter((s) => s.kind === 'dim').length && `${selection.filter((s) => s.kind === 'dim').length} cote(s)`,
  ].filter(Boolean);
  info.textContent = `${selection.length} éléments : ${parts.join(', ')}`;
  props.append(info);
  const phased = [...walls, ...items];
  if (phased.length) {
    const cur = new Set(phased.map(statusOf));
    props.append(
      field('Phase', cur.size === 1 ? [...cur][0] : '', (v) => edit(() => phased.forEach((x) => (x.status = v as Status))), {
        select: cur.size === 1 ? statusOptions : [['', '— mixte —'], ...statusOptions],
      }),
    );
  }
  if (walls.length) {
    props.append(
      field('Épaisseur (m)', walls[0].thickness, (v) => {
        const n = positive(v, 0.02);
        if (n !== null) edit(() => walls.forEach((w) => (w.thickness = n)));
      }, { step: 0.01 }),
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
    field('Angle (°)', ((Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI + 360) % 360, (v) => {
      const deg = parseFloat(v);
      if (!isFinite(deg)) return renderProps();
      edit(() => {
        const rad = (deg * Math.PI) / 180;
        const L = wallLength(w);
        const round = (n: number) => Math.round(n * 1e4) / 1e4;
        const nb = { x: round(w.a.x + Math.cos(rad) * L), y: round(w.a.y + Math.sin(rad) * L) };
        coincident(store.level, w.b).forEach((r) => (r.wall[r.end] = { ...nb }));
      });
    }, { step: 5 }),
    field('Phase', statusOf(w), (v) => edit(() => (w.status = v as Status)), { select: statusOptions }),
    field('Épaisseur (m)', w.thickness, (v) => {
      const n = positive(v, 0.02);
      if (n !== null) edit(() => (w.thickness = n));
    }, { step: 0.01 }),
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
      select: [['door', 'Porte'], ['window', 'Fenêtre']],
    }),
    field('Largeur (m)', o.width, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => { o.width = n; clampOpening(w, o); });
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
      if (n !== null) edit(() => { o.pos = n; clampOpening(w, o); });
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
    field('Rotation (°)', it.rot, (v) => {
      const n = parseFloat(v);
      if (isFinite(n)) edit(() => (it.rot = ((n % 360) + 360) % 360));
    }, { step: 15 }),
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
    row('Surface au sol', `${fmt(r.area)} m²`) + row('Périmètre', `${fmt(r.perimeter)} m`) + row('Surface des murs', `${fmt(r.wallArea)} m²`);
  props.append(paintLabel, sw, info);
}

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
        button('Supprimer ce niveau', () => {
          if (!confirm(`Supprimer le niveau « ${l.name} » et tout son contenu ? (annulable avec Ctrl+Z)`)) return;
          plan.select(null);
          edit(() => store.removeLevel(l.id));
        }, 'red'),
      ),
    );
  }
  $('level-badge').textContent = store.doc.levels.length > 1 ? `${l.name} (${l.elevation >= 0 ? '+' : ''}${fmt(l.elevation)} m)` : '';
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
    const fill = s.t === 'line' ? 'none' : s.fill ?? 'none';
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
    const entries = CATALOG.filter((e) => e.cat === cat && (!q || norm(e.label).includes(norm(q)) || norm(cat).includes(norm(q))));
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
      const id = uid();
      store.images[id] = src;
      // échelle provisoire : l'image fait 10 m de large, à calibrer ensuite
      const mpp = 10 / img.naturalWidth;
      edit(() => {
        store.level.background = { imageId: id, x: 0, y: 0, mpp, pw: img.naturalWidth, ph: img.naturalHeight, opacity: 0.5 };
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
    field('Opacité', bg.opacity, (v) => {
      bg.opacity = parseFloat(v);
      store.emit();
    }, { range: [0.05, 1, 0.05], live: true }),
    field('Largeur réelle (m)', bg.pw * bg.mpp, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => (bg.mpp = n / bg.pw));
    }, { step: 0.1 }),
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
  const hour = field(`Heure : ${hourLabel(s.hour)}`, s.hour, (v) => {
    set(() => (s.hour = parseFloat(v)));
    hour.firstChild!.textContent = `Heure : ${hourLabel(s.hour)}`;
  }, { range: [4, 22, 0.25], live: true });
  $('render-props').replaceChildren(
    field('Affichage', s.render, (v) => set(() => (s.render = v as 'phases' | 'final')), {
      select: [['phases', 'Phases des travaux'], ['final', 'Après travaux']],
    }),
    checkbox('Tous les niveaux', s.showAllLevels, (v) => set(() => (s.showAllLevels = v))),
    field('Nord (°)', s.north, (v) => {
      const n = parseFloat(v);
      if (isFinite(n)) set(() => (s.north = ((n % 360) + 360) % 360));
    }, { step: 5 }),
    field('Latitude (°)', s.latitude, (v) => {
      const n = parseFloat(v);
      if (isFinite(n) && Math.abs(n) <= 90) set(() => (s.latitude = n));
    }, { step: 0.5 }),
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
  ($('undo') as HTMLButtonElement).disabled = !store.canUndo;
  ($('redo') as HTMLButtonElement).disabled = !store.canRedo;
}
// initialisation, une fois tout défini
store.subscribe(refresh);
plan.onSelect = renderProps;
plan.setTool('select');
refresh();
