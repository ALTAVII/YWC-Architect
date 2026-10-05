// Unités : mètres. Plan 2D : (x, y), y vers le bas. En 3D : (x, hauteur, y).

export interface Pt {
  x: number;
  y: number;
}

/** existant, à démolir, à construire */
export type Status = 'existing' | 'demolish' | 'new';

export const STATUS_LABELS: Record<Status, string> = {
  existing: 'Existant',
  demolish: 'À démolir',
  new: 'À construire',
};

export interface Wall {
  id: string;
  a: Pt;
  b: Pt;
  thickness: number;
  height: number;
  status?: Status;
}

/** Cote manuelle entre deux points ; offset = décalage (m) de la ligne de cote. */
export interface Dimension {
  id: string;
  a: Pt;
  b: Pt;
  offset: number;
}

/**
 * Nom et finitions d'une pièce, ancrés en un point : la pièce qui contient le point
 * reçoit ces valeurs (les pièces sont recalculées à partir des murs).
 */
export interface RoomLabel {
  id: string;
  p: Pt;
  name: string;
  /** identifiant de revêtement de sol (voir materials.ts) */
  floor?: string;
  /** couleur de peinture des murs, '#rrggbb' */
  wallColor?: string;
}

export interface Opening {
  id: string;
  wallId: string;
  /** distance (m) du centre de l'ouverture depuis le point a du mur */
  pos: number;
  width: number;
  height: number;
  sill: number;
  kind: 'door' | 'window';
}

/** Meuble ou équipement (voir catalog.ts). */
export interface Item {
  id: string;
  type: string;
  /** centre */
  x: number;
  y: number;
  /** rotation en degrés, sens horaire à l'écran */
  rot: number;
  /** largeur (x local), profondeur (y local), hauteur */
  w: number;
  d: number;
  h: number;
  /** hauteur du dessous de l'objet par rapport au sol du niveau */
  elev: number;
  color?: string;
  status?: Status;
}

/** Plan scanné / photo affiché sous le dessin, pour recalquer un existant. */
export interface Background {
  imageId: string;
  /** position du coin haut-gauche (m) */
  x: number;
  y: number;
  /** mètres par pixel de l'image */
  mpp: number;
  /** taille de l'image en pixels */
  pw: number;
  ph: number;
  opacity: number;
}

/** Ligne de coupe, commune à tous les niveaux : on regarde vers la gauche du trajet a → b (à l'écran). */
export interface Section {
  id: string;
  name: string;
  a: Pt;
  b: Pt;
}

/** Photo de l'existant (état des lieux), repérée sur le plan. */
export interface Photo {
  id: string;
  p: Pt;
  /** clé dans Store.images */
  imageId: string;
  caption: string;
  /** date de prise de vue 'AAAA-MM-JJ' */
  date?: string;
  /** direction de prise de vue en degrés, sens horaire depuis le haut de l'écran (comme la rotation des objets) */
  dir?: number;
}

/** Vue 3D mémorisée : image + position de la caméra et réglages d'affichage pour la retrouver. */
export interface Shot3D {
  id: string;
  name: string;
  /** clé dans Store.images (JPEG) */
  imageId: string;
  pos: [number, number, number];
  target: [number, number, number];
  levelId: string;
  render: 'phases' | 'final';
  showAllLevels: boolean;
  hour: number;
  /** réglage de date du soleil, 'MM-JJ' */
  sun: string;
  /** date de création 'AAAA-MM-JJ' */
  created: string;
}

export interface Level {
  id: string;
  name: string;
  /** altitude du sol fini (m) */
  elevation: number;
  /** hauteur sous plafond par défaut des nouveaux murs */
  height: number;
  walls: Wall[];
  openings: Opening[];
  dimensions: Dimension[];
  labels: RoomLabel[];
  items: Item[];
  photos: Photo[];
  background?: Background;
}

export interface Settings {
  /** direction du nord sur le plan, en degrés depuis le haut de l'écran, sens horaire */
  north: number;
  latitude: number;
  /** 'MM-JJ' */
  date: string;
  /** heure solaire, 0–24 */
  hour: number;
  /** 3D : afficher les niveaux au-dessus du niveau courant */
  showAllLevels: boolean;
  /** 3D : 'phases' = couleurs des travaux ; 'final' = résultat après travaux (démolitions masquées) */
  render: 'phases' | 'final';
  /** cotation automatique affichée sur le plan (recalculée à chaque modification) */
  autoDims: AutoDims;
}

/** 'none' : longueurs des murs seulement ; 'interior' : pièces ; 'exterior' : façades + hors-tout ; 'all' : les deux */
export type AutoDims = 'none' | 'interior' | 'exterior' | 'all';

export interface Project {
  levels: Level[];
  sections: Section[];
  shots: Shot3D[];
  settings: Settings;
}

export const SLAB = 0.2; // épaisseur des planchers (m)

export const DEFAULTS = {
  thickness: 0.2,
  height: 2.5,
  door: { width: 0.9, height: 2.05, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
};

export const DEFAULT_SETTINGS: Settings = {
  north: 0,
  latitude: 46.5,
  date: '06-21',
  hour: 15,
  showAllLevels: false,
  render: 'phases',
  autoDims: 'none',
};

const EPS = 1e-6;
let counter = 0;
export const uid = (): string =>
  Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 5);

export function newLevel(name: string, elevation: number, height = DEFAULTS.height): Level {
  return {
    id: uid(),
    name,
    elevation,
    height,
    walls: [],
    openings: [],
    dimensions: [],
    labels: [],
    items: [],
    photos: [],
  };
}

// ---------- validation des données lues (fichier .ywc, stockage local) ----------
// Les entrées invalides sont écartées plutôt que de planter plus loin ; les champs facultatifs
// mal typés sont ignorés.

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, d: number): number => (isNum(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d);
const pt = (v: unknown): Pt | null => (isRec(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null);
const STATUSES: readonly string[] = ['existing', 'demolish', 'new'];
const status = (v: unknown): Status | undefined =>
  typeof v === 'string' && STATUSES.includes(v) ? (v as Status) : undefined;
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
/** applique `f` à chaque entrée valide (f retourne null pour écarter) */
const each = <T>(v: unknown, f: (r: Rec) => T | null): T[] =>
  list(v)
    .map(f)
    .filter((x): x is T => x !== null);

function wallOf(r: Rec): Wall | null {
  const a = pt(r.a);
  const b = pt(r.b);
  if (!a || !b) return null;
  return {
    id: str(r.id, uid()),
    a,
    b,
    thickness: num(r.thickness, DEFAULTS.thickness),
    height: num(r.height, DEFAULTS.height),
    status: status(r.status),
  };
}

function openingOf(r: Rec): Opening | null {
  if (typeof r.wallId !== 'string' || (r.kind !== 'door' && r.kind !== 'window')) return null;
  const d = DEFAULTS[r.kind];
  return {
    id: str(r.id, uid()),
    wallId: r.wallId,
    pos: num(r.pos, 0),
    width: num(r.width, d.width),
    height: num(r.height, d.height),
    sill: num(r.sill, d.sill),
    kind: r.kind,
  };
}

function dimensionOf(r: Rec): Dimension | null {
  const a = pt(r.a);
  const b = pt(r.b);
  return a && b ? { id: str(r.id, uid()), a, b, offset: num(r.offset, 0) } : null;
}

function labelOf(r: Rec): RoomLabel | null {
  const p = pt(r.p);
  if (!p) return null;
  return {
    id: str(r.id, uid()),
    p,
    name: str(r.name, ''),
    floor: typeof r.floor === 'string' ? r.floor : undefined,
    wallColor: typeof r.wallColor === 'string' ? r.wallColor : undefined,
  };
}

function itemOf(r: Rec): Item | null {
  if (typeof r.type !== 'string' || !isNum(r.x) || !isNum(r.y)) return null;
  return {
    id: str(r.id, uid()),
    type: r.type,
    x: r.x,
    y: r.y,
    rot: num(r.rot, 0),
    w: num(r.w, 1),
    d: num(r.d, 1),
    h: num(r.h, 1),
    elev: num(r.elev, 0),
    color: typeof r.color === 'string' ? r.color : undefined,
    status: status(r.status),
  };
}

function photoOf(r: Rec): Photo | null {
  const p = pt(r.p);
  if (!p || typeof r.imageId !== 'string') return null;
  return {
    id: str(r.id, uid()),
    p,
    imageId: r.imageId,
    caption: str(r.caption, ''),
    date: typeof r.date === 'string' ? r.date : undefined,
    dir: isNum(r.dir) ? r.dir : undefined,
  };
}

function backgroundOf(v: unknown): Background | undefined {
  if (!isRec(v) || typeof v.imageId !== 'string' || !isNum(v.mpp) || v.mpp <= 0) return undefined;
  return {
    imageId: v.imageId,
    x: num(v.x, 0),
    y: num(v.y, 0),
    mpp: v.mpp,
    pw: num(v.pw, 1),
    ph: num(v.ph, 1),
    opacity: num(v.opacity, 0.5),
  };
}

function sectionOf(r: Rec): Section | null {
  const a = pt(r.a);
  const b = pt(r.b);
  return a && b ? { id: str(r.id, uid()), name: str(r.name, 'A'), a, b } : null;
}

const tuple3 = (v: unknown): [number, number, number] | null =>
  Array.isArray(v) && v.length === 3 && v.every(isNum) ? [v[0], v[1], v[2]] : null;

function shotOf(r: Rec): Shot3D | null {
  const pos = tuple3(r.pos);
  const target = tuple3(r.target);
  if (!pos || !target || typeof r.imageId !== 'string') return null;
  return {
    id: str(r.id, uid()),
    name: str(r.name, 'Vue'),
    imageId: r.imageId,
    pos,
    target,
    levelId: str(r.levelId, ''),
    render: r.render === 'final' ? 'final' : 'phases',
    showAllLevels: r.showAllLevels === true,
    hour: num(r.hour, DEFAULT_SETTINGS.hour),
    sun: str(r.sun, DEFAULT_SETTINGS.date),
    created: str(r.created, ''),
  };
}

const AUTODIMS: readonly string[] = ['none', 'interior', 'exterior', 'all'];

function settingsOf(v: unknown): Settings {
  const r = isRec(v) ? v : {};
  const d = DEFAULT_SETTINGS;
  return {
    north: num(r.north, d.north),
    latitude: num(r.latitude, d.latitude),
    date: str(r.date, d.date),
    hour: num(r.hour, d.hour),
    showAllLevels: typeof r.showAllLevels === 'boolean' ? r.showAllLevels : d.showAllLevels,
    render: r.render === 'final' ? 'final' : 'phases',
    autoDims: typeof r.autoDims === 'string' && AUTODIMS.includes(r.autoDims) ? (r.autoDims as AutoDims) : d.autoDims,
  };
}

function normalizeLevel(l: Rec, i: number): Level {
  const walls = each(l.walls, wallOf);
  const ids = new Set(walls.map((w) => w.id));
  return {
    id: str(l.id, uid()),
    name: str(l.name, i === 0 ? 'Rez-de-chaussée' : `Niveau ${i}`),
    elevation: num(l.elevation, 0),
    height: num(l.height, DEFAULTS.height),
    walls,
    // une ouverture dont le mur a disparu ne peut plus être placée
    openings: each(l.openings, openingOf).filter((o) => ids.has(o.wallId)),
    dimensions: each(l.dimensions, dimensionOf),
    labels: each(l.labels, labelOf),
    items: each(l.items, itemOf),
    photos: each(l.photos, photoOf),
    background: backgroundOf(l.background),
  };
}

// ---------- version du format de fichier ----------
// À incrémenter quand le format change de façon incompatible, avec une étape dans migrate().
// 0 : fichiers sans numéro (un seul plan à la racine, ou déjà des niveaux) ; 1 : numéro de version écrit.

export const FORMAT_VERSION = 1;

/** Fichier écrit par une version plus récente du logiciel. */
export class FormatError extends Error {}

/** Amène des données de n'importe quelle version au format courant. */
export function migrate(raw: unknown): Rec {
  const r: Rec = isRec(raw) ? { ...raw } : {};
  const v = isNum(r.version) ? r.version : 0;
  if (v > FORMAT_VERSION) {
    throw new FormatError(
      `Ce projet a été créé avec une version plus récente de YWC Architect (format ${v}, celle-ci gère jusqu'au format ${FORMAT_VERSION}). Mettez le logiciel à jour pour l'ouvrir.`,
    );
  }
  if (v < 1 && !Array.isArray(r.levels) && Array.isArray(r.walls)) {
    // ancien format : un seul plan à la racine
    r.levels = [{ walls: r.walls, openings: r.openings, dimensions: r.dimensions, labels: r.labels }];
  }
  r.version = FORMAT_VERSION;
  return r;
}

/** Accepte toutes les versions du format ; tolère des données incomplètes ou mal typées. */
export function normalize(raw: unknown): Project {
  const r = migrate(raw);
  const levels: Level[] = list(r.levels).map(normalizeLevel);
  if (!levels.length) levels.push(newLevel('Rez-de-chaussée', 0));
  return {
    levels,
    sections: each(r.sections, sectionOf),
    shots: each(r.shots, shotOf),
    settings: settingsOf(r.settings),
  };
}

export const statusOf = (o: { status?: Status }): Status => o.status ?? 'existing';

export interface EndRef {
  wall: Wall;
  end: 'a' | 'b';
}

export const wallLength = (w: Wall): number => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);

export const wallDir = (w: Wall): Pt => {
  const l = wallLength(w) || 1;
  return { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l };
};

const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) < EPS && Math.abs(p.y - q.y) < EPS;

/** Toutes les extrémités de murs situées exactement en p. */
export function coincident(level: Level, p: Pt): EndRef[] {
  const out: EndRef[] = [];
  for (const wall of level.walls) {
    if (same(wall.a, p)) out.push({ wall, end: 'a' });
    if (same(wall.b, p)) out.push({ wall, end: 'b' });
  }
  return out;
}

/** Prolongement (m) de chaque extrémité quand un autre mur y est raccordé, pour des angles propres. */
export function wallExtents(level: Level, w: Wall): [number, number] {
  const joined = (p: Pt) => coincident(level, p).some((r) => r.wall !== w);
  return [joined(w.a) ? w.thickness / 2 : 0, joined(w.b) ? w.thickness / 2 : 0];
}

/** Contour (4 coins) d'un mur, prolongé aux jonctions. */
export function wallPolygon(level: Level, w: Wall): Pt[] {
  const d = wallDir(w);
  const n = { x: -d.y, y: d.x };
  const [e0, e1] = wallExtents(level, w);
  const a = { x: w.a.x - d.x * e0, y: w.a.y - d.y * e0 };
  const b = { x: w.b.x + d.x * e1, y: w.b.y + d.y * e1 };
  const t = w.thickness / 2;
  return [
    { x: a.x + n.x * t, y: a.y + n.y * t },
    { x: b.x + n.x * t, y: b.y + n.y * t },
    { x: b.x - n.x * t, y: b.y - n.y * t },
    { x: a.x - n.x * t, y: a.y - n.y * t },
  ];
}

/** Coins d'un objet (rectangle tourné). */
export function itemCorners(it: Item, margin = 0): Pt[] {
  const r = (it.rot * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const hw = it.w / 2 + margin;
  const hd = it.d / 2 + margin;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([lx, ly]) => ({ x: it.x + lx * c - ly * s, y: it.y + lx * s + ly * c }));
}

/** Coordonnées locales (repère de l'objet) d'un point du plan. */
export function toItemLocal(it: Item, p: Pt): Pt {
  const r = (it.rot * Math.PI) / 180;
  const dx = p.x - it.x;
  const dy = p.y - it.y;
  return { x: dx * Math.cos(r) + dy * Math.sin(r), y: -dx * Math.sin(r) + dy * Math.cos(r) };
}

export function clampOpening(w: Wall, o: Opening): void {
  const half = o.width / 2;
  o.pos = Math.min(Math.max(o.pos, half), Math.max(half, wallLength(w) - half));
}

export function summary(level: Level) {
  let length = 0;
  let gross = 0;
  for (const w of level.walls) {
    const l = wallLength(w);
    length += l;
    gross += l * w.height;
  }
  let holes = 0;
  for (const o of level.openings) holes += o.width * o.height;

  // métré par phase (une face de mur, ouvertures déduites)
  const phase = {
    existing: { length: 0, face: 0 },
    demolish: { length: 0, face: 0 },
    new: { length: 0, face: 0 },
  };
  for (const w of level.walls) {
    const p = phase[statusOf(w)];
    const l = wallLength(w);
    p.length += l;
    p.face += l * w.height;
  }
  for (const o of level.openings) {
    const w = level.walls.find((x) => x.id === o.wallId);
    if (w) phase[statusOf(w)].face -= o.width * o.height;
  }
  return {
    walls: level.walls.length,
    doors: level.openings.filter((o) => o.kind === 'door').length,
    windows: level.openings.filter((o) => o.kind === 'window').length,
    items: level.items.length,
    length,
    /** surface nette d'une face de mur (ouvertures déduites) */
    netFace: Math.max(0, gross - holes),
    phase,
  };
}

export const sortedLevels = (doc: Project): Level[] => [...doc.levels].sort((a, b) => a.elevation - b.elevation);

/** Numéro de chaque photo (1, 2, 3…), du niveau le plus bas au plus haut. */
export function photoNumbers(doc: Project): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of sortedLevels(doc)) for (const ph of l.photos) out.set(ph.id, out.size + 1);
  return out;
}

type Snapshot = Map<string, string>;

export class Store {
  doc: Project = normalize({});
  /** niveau affiché / édité (hors historique) */
  levelId = this.doc.levels[0].id;
  /** images des plans de fond (hors historique : trop lourdes pour les instantanés) */
  images: Record<string, string> = {};
  /** incrémenté à chaque émission : sert à invalider les calculs en cache */
  version = 0;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  /** dernier instantané pris : sert à partager les morceaux inchangés */
  private lastSnap: Snapshot = new Map();
  private listeners = new Set<() => void>();

  get level(): Level {
    return this.doc.levels.find((l) => l.id === this.levelId) ?? this.doc.levels[0];
  }

  /** Niveau situé juste sous le niveau courant. */
  get levelBelow(): Level | undefined {
    const sorted = sortedLevels(this.doc);
    const i = sorted.indexOf(this.level);
    return i > 0 ? sorted[i - 1] : undefined;
  }

  setLevel(id: string): void {
    this.levelId = id;
    this.emit();
  }

  subscribe(fn: () => void): void {
    this.listeners.add(fn);
  }

  emit(): void {
    this.version++;
    // une vue en erreur ne doit pas empêcher les autres de se mettre à jour
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error(e);
      }
    });
  }

  /**
   * Instantané du document, découpé en morceaux (une chaîne JSON par niveau et par collection) :
   * un morceau identique au précédent réutilise la même chaîne, donc 100 niveaux d'annulation
   * ne coûtent que les parties réellement modifiées.
   */
  private snapshot(): Snapshot {
    const prev = this.lastSnap;
    const snap: Snapshot = new Map();
    const put = (key: string, value: unknown): void => {
      if (value === undefined) return;
      let json = JSON.stringify(value);
      const old = prev.get(key);
      if (old === json) json = old;
      snap.set(key, json);
    };
    const d = this.doc;
    put('levels', d.levels.length);
    d.levels.forEach((l, i) => {
      for (const [k, v] of Object.entries(l)) put(`L${i}.${k}`, v);
    });
    put('sections', d.sections);
    put('shots', d.shots);
    put('settings', d.settings);
    this.lastSnap = snap;
    return snap;
  }

  private restore(snap: Snapshot): void {
    const levels: Record<string, unknown>[] = Array.from({ length: JSON.parse(snap.get('levels') ?? '0') }, () => ({}));
    for (const [key, json] of snap) {
      const m = /^L(\d+)\.(.+)$/.exec(key);
      if (m) levels[Number(m[1])][m[2]] = JSON.parse(json);
    }
    this.doc = {
      levels,
      sections: JSON.parse(snap.get('sections') ?? '[]'),
      shots: JSON.parse(snap.get('shots') ?? '[]'),
      settings: JSON.parse(snap.get('settings') ?? '{}'),
    } as unknown as Project;
    this.lastSnap = snap;
  }

  /** À appeler avant toute modification annulable. */
  checkpoint(): void {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (s === undefined) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
    this.emit();
  }

  redo(): void {
    const s = this.redoStack.pop();
    if (s === undefined) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
    this.emit();
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Remplace tout le document (annulable). */
  load(raw: unknown, images: Record<string, string> = {}): void {
    const doc = normalize(raw); // avant le checkpoint : un fichier refusé ne laisse pas d'entrée d'historique
    this.checkpoint();
    this.doc = doc;
    this.images = { ...this.images, ...images };
    this.levelId = sortedLevels(this.doc)[0].id;
    this.emit();
  }

  /** Images utilisées par le document (plans de fond, photos). */
  imageIds(): Set<string> {
    const used = new Set<string>();
    for (const s of this.doc.shots) used.add(s.imageId);
    for (const l of this.doc.levels) {
      if (l.background) used.add(l.background.imageId);
      for (const ph of l.photos) used.add(ph.imageId);
    }
    return used;
  }

  /** Document seul (sans images), avec le numéro de version du format. */
  docJson(): string {
    return JSON.stringify({ version: FORMAT_VERSION, ...this.doc });
  }

  /** Document + images référencées, pour l'enregistrement. */
  serialize(): string {
    const used = this.imageIds();
    const images = Object.fromEntries(Object.entries(this.images).filter(([k]) => used.has(k)));
    return JSON.stringify({ version: FORMAT_VERSION, ...this.doc, images });
  }

  addLevel(name: string, copyFrom?: Level): Level {
    const top = sortedLevels(this.doc).at(-1)!;
    const wallTop = Math.max(top.height, ...top.walls.map((w) => w.height));
    const l = newLevel(name, Math.round((top.elevation + wallTop + SLAB) * 100) / 100, top.height);
    if (copyFrom) {
      // reprend uniquement les murs (et leurs fenêtres) : base pour dessiner l'étage
      const ids = new Map<string, string>();
      for (const w of copyFrom.walls) {
        const nw = { ...structuredClone(w), id: uid(), height: l.height, status: undefined };
        ids.set(w.id, nw.id);
        l.walls.push(nw);
      }
      for (const o of copyFrom.openings) {
        if (o.kind === 'window' && ids.has(o.wallId)) l.openings.push({ ...o, id: uid(), wallId: ids.get(o.wallId)! });
      }
    }
    this.doc.levels.push(l);
    this.levelId = l.id;
    return l;
  }

  removeLevel(id: string): void {
    if (this.doc.levels.length <= 1) return;
    this.doc.levels = this.doc.levels.filter((l) => l.id !== id);
    if (this.levelId === id) this.levelId = sortedLevels(this.doc)[0].id;
  }

  addDimension(a: Pt, b: Pt, offset: number): Dimension {
    const d: Dimension = { id: uid(), a: { ...a }, b: { ...b }, offset };
    this.level.dimensions.push(d);
    return d;
  }

  removeDimension(id: string): void {
    this.level.dimensions = this.level.dimensions.filter((d) => d.id !== id);
  }

  dimension(id: string): Dimension | undefined {
    return this.level.dimensions.find((d) => d.id === id);
  }

  addWall(a: Pt, b: Pt): Wall {
    const w: Wall = { id: uid(), a: { ...a }, b: { ...b }, thickness: DEFAULTS.thickness, height: this.level.height };
    this.level.walls.push(w);
    return w;
  }

  addOpening(w: Wall, kind: 'door' | 'window', pos: number): Opening {
    const d = DEFAULTS[kind];
    const o: Opening = { id: uid(), wallId: w.id, pos, kind, width: d.width, height: d.height, sill: d.sill };
    clampOpening(w, o);
    this.level.openings.push(o);
    return o;
  }

  addItem(it: Omit<Item, 'id'>): Item {
    const item = { ...it, id: uid() };
    this.level.items.push(item);
    return item;
  }

  /** Nouvelle coupe nommée A, B, C… (première lettre libre). */
  addSection(a: Pt, b: Pt): Section {
    const used = new Set(this.doc.sections.map((s) => s.name));
    let name = '';
    for (let i = 0; !name || used.has(name); i++) name = i < 26 ? String.fromCharCode(65 + i) : `C${i - 25}`;
    const s: Section = { id: uid(), name, a: { ...a }, b: { ...b } };
    this.doc.sections.push(s);
    return s;
  }

  section(id: string): Section | undefined {
    return this.doc.sections.find((s) => s.id === id);
  }

  removeShot(id: string): void {
    this.doc.shots = this.doc.shots.filter((s) => s.id !== id);
  }

  removeSection(id: string): void {
    this.doc.sections = this.doc.sections.filter((s) => s.id !== id);
  }

  addPhoto(p: Pt, imageId: string, extra: Partial<Omit<Photo, 'id' | 'p' | 'imageId'>> = {}): Photo {
    const ph: Photo = { id: uid(), p: { ...p }, imageId, caption: '', ...extra };
    this.level.photos.push(ph);
    return ph;
  }

  photo(id: string): Photo | undefined {
    return this.level.photos.find((p) => p.id === id);
  }

  removePhoto(id: string): void {
    this.level.photos = this.level.photos.filter((p) => p.id !== id);
  }

  removeWall(id: string): void {
    this.level.walls = this.level.walls.filter((w) => w.id !== id);
    this.level.openings = this.level.openings.filter((o) => o.wallId !== id);
  }

  removeOpening(id: string): void {
    this.level.openings = this.level.openings.filter((o) => o.id !== id);
  }

  removeItem(id: string): void {
    this.level.items = this.level.items.filter((i) => i.id !== id);
  }

  wall(id: string): Wall | undefined {
    return this.level.walls.find((w) => w.id === id);
  }

  opening(id: string): Opening | undefined {
    return this.level.openings.find((o) => o.id === id);
  }

  item(id: string): Item | undefined {
    return this.level.items.find((i) => i.id === id);
  }
}
