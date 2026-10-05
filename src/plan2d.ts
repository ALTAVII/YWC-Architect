import { autoDimsFor } from './autodims';
import { Shape, catalogEntry, symbol } from './catalog';
import { floorById } from './materials';
import {
  DEFAULTS,
  Dimension,
  EndRef,
  Item,
  Level,
  Opening,
  Photo,
  Pt,
  Section,
  Status,
  Store,
  Wall,
  clampOpening,
  coincident,
  itemCorners,
  photoNumbers,
  statusOf,
  toItemLocal,
  wallDir,
  wallLength,
  wallPolygon,
} from './model';
import { Mover, SelItem, movers, removeSelection } from './ops';
import { Room, pointInPoly, roomsOf } from './rooms';

export type Tool =
  'select' | 'wall' | 'door' | 'window' | 'dimension' | 'item' | 'section' | 'photo' | 'erase' | 'calibrate' | 'bgmove';

/** Mur ou façade regardé dans le volet des élévations, souligné sur le plan (v = sens du regard). */
export interface Focus {
  a: Pt;
  b: Pt;
  v: Pt;
}
export type Sel = SelItem | null;

type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { kind: 'refs'; refs: EndRef[]; moved: boolean }
  | { kind: 'move'; movers: Mover[]; orig: Pt[]; start: Pt; moved: boolean; single?: Item }
  | { kind: 'rotate'; item: Item; moved: boolean }
  | { kind: 'photodir'; photo: Photo; moved: boolean }
  | { kind: 'secEnd'; sec: Section; end: 'a' | 'b'; moved: boolean }
  | { kind: 'opening'; o: Opening; moved: boolean }
  | { kind: 'dim'; d: Dimension; moved: boolean }
  | { kind: 'marquee'; start: Pt; end: Pt; add: boolean }
  | { kind: 'bg'; start: Pt; ox: number; oy: number; moved: boolean };

const STATUS_COLORS: Record<Status, string> = {
  existing: '#3a3f4b',
  demolish: '#f2c230',
  new: '#d9473f',
};
const ITEM_INK: Record<Status, string> = {
  existing: '#2b2f38',
  demolish: '#b8900a',
  new: '#d9473f',
};

const COLORS = {
  bg: '#f4f5f7',
  gridMinor: '#e4e6ea',
  gridMajor: '#cfd3da',
  wall: '#3a3f4b',
  sel: '#2f7bff',
  hole: '#f4f5f7',
  text: '#1d2330',
  preview: 'rgba(47,123,255,0.55)',
  room: 'rgba(47,123,255,0.09)',
  roomSel: 'rgba(47,123,255,0.22)',
  dim: '#0d7a5f',
  autoDim: '#3f8f7a',
  section: '#7a3fb0',
  photo: '#e8833a',
  focus: 'rgba(232,131,58,0.55)',
  guide: '#e0457b',
  ghost: 'rgba(58,63,75,0.18)',
};

const round = (v: number, n = 4): number => Math.round(v * 10 ** n) / 10 ** n;
const same = (a: SelItem, b: SelItem) => a.kind === b.kind && a.id === b.id;

export class Plan2D {
  tool: Tool = 'select';
  selection: SelItem[] = [];
  /** type de meuble posé par l'outil 'item' */
  itemType = 'sofa';
  /** pas de la grille en m ; 0 = automatique selon le zoom */
  gridStep = 0;
  /** magnétisme (grille, extrémités, guides) */
  magnet = true;

  onSelect: () => void = () => {};
  onTool: (t: Tool) => void = () => {};
  /** calibrage du plan de fond : deux points cliqués */
  onCalibrate: (a: Pt, b: Pt) => void = () => {};
  /** outil Photo : point cliqué (le choix des fichiers est fait par l'appelant) */
  onPhoto: (p: Pt) => void = () => {};
  /** une coupe vient d'être tracée */
  onSection: (s: Section) => void = () => {};
  /** vue d'élévation affichée à côté, soulignée sur le plan */
  focus: Focus | null = null;

  private ctx: CanvasRenderingContext2D;
  private scale = 60; // px par mètre
  private ox = 0;
  private oy = 0;
  private start: Pt | null = null;
  cursor: Pt | null = null;
  private typed = '';
  private drag: Drag | null = null;
  private dirty = true;
  private preview: { wall: Wall; pos: number } | null = null;
  private dimA: Pt | null = null;
  private dimB: Pt | null = null;
  private calA: Pt | null = null;
  private secA: Pt | null = null;
  private secB: Pt | null = null;
  /** valeurs de cotes déjà placées à l'écran (évite les chevauchements) */
  private placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  private previewRot = 0;
  private guides: [Pt, Pt][] = [];
  private altKey = false;
  private images = new Map<string, HTMLImageElement>();

  constructor(
    private canvas: HTMLCanvasElement,
    private store: Store,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.ox = canvas.clientWidth / 2;
    this.oy = canvas.clientHeight / 2;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('dblclick', () => this.endChain());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    store.subscribe(() => {
      const kept = this.selection.filter((s) => this.exists(s));
      if (kept.length !== this.selection.length) this.select(kept);
      this.invalidate();
    });
    const loop = () => {
      if (this.dirty) {
        this.dirty = false;
        this.draw();
      }
      requestAnimationFrame(loop);
    };
    loop();
  }

  // ---------- API ----------

  /** Élément sélectionné quand il n'y en a qu'un. */
  get sel(): Sel {
    return this.selection.length === 1 ? this.selection[0] : null;
  }

  setTool(t: Tool): void {
    this.tool = t;
    this.endChain();
    this.preview = null;
    this.canvas.style.cursor = t === 'select' ? 'default' : t === 'bgmove' ? 'move' : 'crosshair';
    this.onTool(t);
    this.invalidate();
  }

  setItemType(type: string): void {
    this.itemType = type;
    this.previewRot = 0;
    this.setTool('item');
  }

  select(s: SelItem | SelItem[] | null): void {
    this.selection = s === null ? [] : Array.isArray(s) ? s : [s];
    this.onSelect();
    this.invalidate();
  }

  selectAll(): void {
    const l = this.store.level;
    this.select([
      ...l.walls.map((w) => ({ kind: 'wall' as const, id: w.id })),
      ...l.items.map((i) => ({ kind: 'item' as const, id: i.id })),
      ...l.dimensions.map((d) => ({ kind: 'dim' as const, id: d.id })),
      ...l.photos.map((p) => ({ kind: 'photo' as const, id: p.id })),
    ]);
  }

  isSelected(kind: SelItem['kind'], id: string): boolean {
    return this.selection.some((s) => s.kind === kind && s.id === id);
  }

  invalidate(): void {
    this.dirty = true;
  }

  get step(): number {
    return this.gridStep || (this.scale >= 40 ? 0.05 : 0.1);
  }

  fit(): void {
    const l = this.store.level;
    const pts: Pt[] = [...l.walls.flatMap((w) => [w.a, w.b]), ...l.items.flatMap((i) => itemCorners(i))];
    if (!pts.length && l.background) {
      const b = l.background;
      pts.push({ x: b.x, y: b.y }, { x: b.x + b.pw * b.mpp, y: b.y + b.ph * b.mpp });
    }
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    if (!pts.length) {
      this.scale = 60;
      this.ox = W / 2;
      this.oy = H / 2;
    } else {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const m = 70;
      this.scale = Math.min(
        200,
        Math.max(10, Math.min((W - 2 * m) / Math.max(maxX - minX, 1), (H - 2 * m) / Math.max(maxY - minY, 1))),
      );
      this.ox = W / 2 - ((minX + maxX) / 2) * this.scale;
      this.oy = H / 2 - ((minY + maxY) / 2) * this.scale;
    }
    this.invalidate();
  }

  /** Retourne true si la touche a été traitée. */
  key(e: KeyboardEvent): boolean {
    if (this.tool === 'wall' && this.start) {
      if (/^[0-9.,]$/.test(e.key)) {
        this.typed += e.key === ',' ? '.' : e.key;
        this.invalidate();
        return true;
      }
      if (e.key === 'Backspace' && this.typed) {
        this.typed = this.typed.slice(0, -1);
        this.invalidate();
        return true;
      }
      if (e.key === 'Enter' && this.typed) {
        this.commitTyped();
        return true;
      }
    }
    if (this.tool === 'item' && e.key.toLowerCase() === 'r') {
      this.previewRot = (this.previewRot + 90) % 360;
      this.invalidate();
      return true;
    }
    if (e.key === 'Escape') {
      if (this.start || this.dimA || this.calA || this.secA) this.endChain();
      else if (this.tool !== 'select') this.setTool('select');
      else this.select(null);
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection.length) {
      this.deleteSelection();
      return true;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (arrows[e.key] && this.selection.length) {
      const k = (e.shiftKey ? 10 : 1) * this.step;
      const [dx, dy] = arrows[e.key];
      this.store.checkpoint();
      for (const m of movers(this.store, this.selection)) {
        const p = m.get();
        m.set({ x: round(p.x + dx * k), y: round(p.y + dy * k) });
      }
      this.clampOpenings();
      this.store.emit();
      return true;
    }
    return false;
  }

  /** Touches de modification maintenues (Alt désactive le magnétisme). */
  modifiers(e: KeyboardEvent): void {
    if (this.altKey !== e.altKey) {
      this.altKey = e.altKey;
      this.invalidate();
    }
  }

  deleteSelection(): void {
    const sel = this.selection.filter((s) => s.kind !== 'room');
    if (!sel.length) return;
    this.store.checkpoint();
    removeSelection(this.store, sel);
    this.select(null);
    this.store.emit();
  }

  png(): string {
    return this.canvas.toDataURL('image/png');
  }

  // ---------- coordonnées ----------

  private world(e: { clientX: number; clientY: number }): Pt {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.ox) / this.scale, y: (e.clientY - r.top - this.oy) / this.scale };
  }

  private screen(p: Pt): Pt {
    return { x: p.x * this.scale + this.ox, y: p.y * this.scale + this.oy };
  }

  private exists(s: SelItem): boolean {
    if (s.kind === 'wall') return !!this.store.wall(s.id);
    if (s.kind === 'opening') return !!this.store.opening(s.id);
    if (s.kind === 'dim') return !!this.store.dimension(s.id);
    if (s.kind === 'item') return !!this.store.item(s.id);
    if (s.kind === 'section') return !!this.store.section(s.id);
    if (s.kind === 'photo') return !!this.store.photo(s.id);
    return roomsOf(this.store).some((r) => r.id === s.id);
  }

  private get snapping(): boolean {
    return this.magnet && !this.altKey;
  }

  private snap(p: Pt, shift: boolean, exclude: Pt[] = []): Pt {
    this.guides = [];
    const level = this.store.level;
    const origin = this.start ?? this.dimA ?? this.secA;
    const ortho = (q: Pt): Pt => {
      if (!shift || !origin) return q;
      const dx = Math.abs(q.x - origin.x);
      const dy = Math.abs(q.y - origin.y);
      return dx >= dy ? { x: q.x, y: origin.y } : { x: origin.x, y: q.y };
    };
    if (!this.snapping) return ortho({ x: round(p.x, 3), y: round(p.y, 3) });

    const r = 12 / this.scale;
    const candidates: Pt[] = [];
    for (const w of level.walls) candidates.push(w.a, w.b);
    if (this.tool === 'dimension') {
      // faces des murs et angles des pièces, pour coter entre surfaces finies
      for (const w of level.walls) candidates.push(...wallPolygon(level, w));
      for (const room of roomsOf(this.store)) candidates.push(...room.inner);
    }
    if (this.tool === 'wall' && this.store.levelBelow) {
      // reprendre les murs de l'étage inférieur
      for (const w of this.store.levelBelow.walls) candidates.push(w.a, w.b);
    }
    let best: Pt | null = null;
    let bd = r;
    for (const q of candidates) {
      if (exclude.includes(q)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best) return { x: round(best.x), y: round(best.y) };

    // accrochage sur le corps d'un mur (jonction en T)
    if (this.tool === 'wall' || this.drag?.kind === 'refs') {
      let hit: Pt | null = null;
      let hd = 8 / this.scale;
      for (const w of level.walls) {
        if (exclude.includes(w.a) || exclude.includes(w.b)) continue;
        const { along, perp } = this.proj(w, p);
        const L = wallLength(w);
        if (along > 0 && along < L && Math.abs(perp) < hd) {
          hd = Math.abs(perp);
          const d = wallDir(w);
          hit = { x: round(w.a.x + d.x * along), y: round(w.a.y + d.y * along) };
        }
      }
      if (hit) return hit;
    }

    const step = this.step;
    let out = ortho({ x: round(Math.round(p.x / step) * step), y: round(Math.round(p.y / step) * step) });

    // guides d'alignement sur les extrémités existantes
    const g = 8 / this.scale;
    let gx: Pt | null = null;
    let gy: Pt | null = null;
    for (const q of candidates) {
      if (exclude.includes(q)) continue;
      if (!gx && Math.abs(q.x - p.x) < g && !(shift && origin && out.x === origin.x)) gx = q;
      if (!gy && Math.abs(q.y - p.y) < g && !(shift && origin && out.y === origin.y)) gy = q;
    }
    if (gx) out = { x: round(gx.x), y: out.y };
    if (gy) out = { x: out.x, y: round(gy.y) };
    if (gx) this.guides.push([gx, out]);
    if (gy) this.guides.push([gy, out]);
    return out;
  }

  // ---------- hit-test ----------

  private proj(w: Wall, p: Pt): { along: number; perp: number } {
    const d = wallDir(w);
    const vx = p.x - w.a.x;
    const vy = p.y - w.a.y;
    return { along: vx * d.x + vy * d.y, perp: -vx * d.y + vy * d.x };
  }

  private hit(p: Pt): Sel {
    const level = this.store.level;
    const pad = 4 / this.scale;
    for (const ph of [...level.photos].reverse()) {
      if (Math.hypot(ph.p.x - p.x, ph.p.y - p.y) * this.scale <= 11) return { kind: 'photo', id: ph.id };
    }
    for (const sec of this.store.doc.sections) {
      const len = Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y) || 1e-9;
      const u = { x: (sec.b.x - sec.a.x) / len, y: (sec.b.y - sec.a.y) / len };
      const vx = p.x - sec.a.x;
      const vy = p.y - sec.a.y;
      const along = vx * u.x + vy * u.y;
      const perp = -vx * u.y + vy * u.x;
      const tol = 5 / this.scale;
      if (along >= -tol && along <= len + tol && Math.abs(perp) <= tol) return { kind: 'section', id: sec.id };
    }
    // objets : les plus petits d'abord (une prise devant une armoire)
    const items = [...level.items].sort((a, b) => a.w * a.d - b.w * b.d);
    for (const it of items) {
      const l = toItemLocal(it, p);
      if (Math.abs(l.x) <= it.w / 2 + pad && Math.abs(l.y) <= it.d / 2 + pad) return { kind: 'item', id: it.id };
    }
    for (const o of level.openings) {
      const w = this.store.wall(o.wallId);
      if (!w) continue;
      const { along, perp } = this.proj(w, p);
      if (Math.abs(along - o.pos) <= o.width / 2 + pad && Math.abs(perp) <= w.thickness / 2 + pad) {
        return { kind: 'opening', id: o.id };
      }
    }
    for (const w of level.walls) {
      const { along, perp } = this.proj(w, p);
      const L = wallLength(w);
      const tol = Math.max(w.thickness / 2, 6 / this.scale);
      if (along >= -tol && along <= L + tol && Math.abs(perp) <= tol) return { kind: 'wall', id: w.id };
    }
    const tolDim = 6 / this.scale;
    for (const d of level.dimensions) {
      const g = this.dimGeom(d);
      const vx = p.x - g.p0.x;
      const vy = p.y - g.p0.y;
      const along = vx * g.u.x + vy * g.u.y;
      const perp = -vx * g.u.y + vy * g.u.x;
      if (along >= -tolDim && along <= g.len + tolDim && Math.abs(perp) <= tolDim) return { kind: 'dim', id: d.id };
    }
    let room: Room | null = null;
    for (const r of roomsOf(this.store)) {
      if (pointInPoly(p, r.poly) && (!room || r.area < room.area)) room = r;
    }
    return room ? { kind: 'room', id: room.id } : null;
  }

  /** Géométrie d'une cote : points de la ligne de cote, direction, longueur. */
  private dimGeom(d: Dimension) {
    const len = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) || 1e-9;
    const u = { x: (d.b.x - d.a.x) / len, y: (d.b.y - d.a.y) / len };
    const n = { x: -u.y, y: u.x };
    return {
      len,
      u,
      n,
      p0: { x: d.a.x + n.x * d.offset, y: d.a.y + n.y * d.offset },
      p1: { x: d.b.x + n.x * d.offset, y: d.b.y + n.y * d.offset },
    };
  }

  private offsetFor(a: Pt, b: Pt, p: Pt): number {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9;
    const off = (-(p.x - a.x) * (b.y - a.y) + (p.y - a.y) * (b.x - a.x)) / len;
    return round(Math.round(off / 0.05) * 0.05);
  }

  private sectionHandleAt(p: Pt): { sec: Section; end: 'a' | 'b' } | null {
    if (this.sel?.kind !== 'section') return null;
    const sec = this.store.section(this.sel.id);
    if (!sec) return null;
    for (const end of ['a', 'b'] as const) {
      if (Math.hypot(sec[end].x - p.x, sec[end].y - p.y) * this.scale <= 10) return { sec, end };
    }
    return null;
  }

  /** Poignée d'orientation d'une photo. */
  private photoHandle(ph: Photo): Pt {
    const r = ((ph.dir ?? 0) * Math.PI) / 180;
    const l = 34 / this.scale;
    return { x: ph.p.x + Math.sin(r) * l, y: ph.p.y - Math.cos(r) * l };
  }

  private handleAt(p: Pt): EndRef | null {
    if (this.sel?.kind !== 'wall') return null;
    const w = this.store.wall(this.sel.id);
    if (!w) return null;
    const r = 10 / this.scale;
    for (const end of ['a', 'b'] as const) {
      if (Math.hypot(w[end].x - p.x, w[end].y - p.y) <= r) return { wall: w, end };
    }
    return null;
  }

  /** Poignée de rotation d'un objet (devant l'objet). */
  private rotHandle(it: Item): Pt {
    const r = (it.rot * Math.PI) / 180;
    const ly = it.d / 2 + 22 / this.scale;
    return { x: it.x - ly * Math.sin(r), y: it.y + ly * Math.cos(r) };
  }

  private nearestWall(p: Pt): { wall: Wall; pos: number } | null {
    let best: { wall: Wall; pos: number } | null = null;
    let bd = 20 / this.scale;
    for (const w of this.store.level.walls) {
      const { along, perp } = this.proj(w, p);
      const L = wallLength(w);
      const d = Math.abs(perp);
      if (along >= 0 && along <= L && d < bd) {
        bd = d;
        best = { wall: w, pos: round(Math.round(along / 0.05) * 0.05, 3) };
      }
    }
    return best;
  }

  /**
   * Position d'un objet posé en p : plaqué contre la face du mur le plus proche
   * (dos au mur) pour les objets muraux, sinon sur la grille.
   */
  private placeItem(p: Pt, type: string, w: number, d: number, rot: number): { x: number; y: number; rot: number } {
    const entry = catalogEntry(type);
    if (entry.wall && this.snapping) {
      let best: { x: number; y: number; rot: number } | null = null;
      let bd = Infinity;
      for (const wall of this.store.level.walls) {
        const { along, perp } = this.proj(wall, p);
        const L = wallLength(wall);
        const reach = wall.thickness / 2 + d / 2 + Math.max(0.3, 25 / this.scale);
        if (along < -0.05 || along > L + 0.05 || Math.abs(perp) > reach) continue;
        if (Math.abs(perp) >= bd) continue;
        bd = Math.abs(perp);
        const side = perp >= 0 ? 1 : -1;
        const dir = wallDir(wall);
        const n = { x: -dir.y * side, y: dir.x * side };
        const a = L > w ? Math.min(Math.max(along, w / 2), L - w / 2) : L / 2;
        const t = Math.round(a / 0.01) * 0.01;
        const off = wall.thickness / 2 + d / 2;
        best = {
          x: round(wall.a.x + dir.x * t + n.x * off),
          y: round(wall.a.y + dir.y * t + n.y * off),
          rot: round(((Math.atan2(-n.x, n.y) * 180) / Math.PI + 360) % 360, 2),
        };
      }
      if (best) return best;
    }
    if (!this.snapping) return { x: round(p.x, 3), y: round(p.y, 3), rot };
    const s = this.step;
    return { x: round(Math.round(p.x / s) * s), y: round(Math.round(p.y / s) * s), rot };
  }

  private clampOpenings(): void {
    this.store.level.openings.forEach((o) => {
      const w = this.store.wall(o.wallId);
      if (w) clampOpening(w, o);
    });
  }

  // ---------- événements ----------

  private down(e: PointerEvent): void {
    this.canvas.setPointerCapture(e.pointerId);
    this.altKey = e.altKey;
    if (e.button === 1 || e.button === 2) {
      this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: this.ox, oy: this.oy };
      return;
    }
    if (e.button !== 0) return;
    const wp = this.world(e);

    if (this.tool === 'wall') {
      const p = this.snap(wp, e.shiftKey);
      if (!this.start) {
        this.start = p;
      } else {
        const first = this.start;
        if (Math.hypot(p.x - first.x, p.y - first.y) >= 0.05) {
          this.store.checkpoint();
          this.store.addWall(first, p);
          this.store.emit();
          this.start = p;
          // fermeture d'une boucle : on termine la chaîne
          if (coincident(this.store.level, p).length > 2) this.endChain();
        }
      }
      this.typed = '';
      this.invalidate();
    } else if (this.tool === 'door' || this.tool === 'window') {
      const n = this.nearestWall(wp);
      if (n) {
        this.store.checkpoint();
        const o = this.store.addOpening(n.wall, this.tool, n.pos);
        this.store.emit();
        this.select({ kind: 'opening', id: o.id });
      }
    } else if (this.tool === 'item') {
      const entry = catalogEntry(this.itemType);
      const pos = this.placeItem(wp, entry.type, entry.w, entry.d, this.previewRot);
      const level = this.store.level;
      this.store.checkpoint();
      const it = this.store.addItem({
        type: entry.type,
        ...pos,
        w: entry.w,
        d: entry.d,
        h: entry.type === 'stairs' ? this.stairsHeight() : entry.h,
        elev: entry.ceiling ? round(level.height - entry.h, 3) : entry.elev,
      });
      this.store.emit();
      this.select({ kind: 'item', id: it.id });
    } else if (this.tool === 'dimension') {
      const p = this.snap(wp, e.shiftKey);
      if (!this.dimA) {
        this.dimA = p;
      } else if (!this.dimB) {
        if (Math.hypot(p.x - this.dimA.x, p.y - this.dimA.y) >= 0.02) this.dimB = p;
      } else {
        this.store.checkpoint();
        const d = this.store.addDimension(this.dimA, this.dimB, this.offsetFor(this.dimA, this.dimB, wp));
        this.dimA = this.dimB = null;
        this.store.emit();
        this.select({ kind: 'dim', id: d.id });
      }
      this.invalidate();
    } else if (this.tool === 'section') {
      const p = this.snap(wp, e.shiftKey);
      if (!this.secA) {
        this.secA = p;
      } else if (!this.secB) {
        if (Math.hypot(p.x - this.secA.x, p.y - this.secA.y) >= 0.2) this.secB = p;
      } else {
        // on regarde du côté du troisième clic
        const [a, b] = this.sectionEnds(this.secA, this.secB, wp);
        this.store.checkpoint();
        const sec = this.store.addSection(a, b);
        this.store.emit();
        this.secA = this.secB = null;
        this.setTool('select');
        this.select({ kind: 'section', id: sec.id });
        this.onSection(sec);
      }
      this.invalidate();
    } else if (this.tool === 'photo') {
      const p = this.snapping ? this.snap(wp, false) : { x: round(wp.x, 3), y: round(wp.y, 3) };
      this.onPhoto(p);
    } else if (this.tool === 'calibrate') {
      if (!this.calA) {
        this.calA = wp;
      } else {
        const a = this.calA;
        this.calA = null;
        this.setTool('select');
        this.onCalibrate(a, wp);
      }
      this.invalidate();
    } else if (this.tool === 'bgmove') {
      const bg = this.store.level.background;
      if (bg) this.drag = { kind: 'bg', start: wp, ox: bg.x, oy: bg.y, moved: false };
    } else if (this.tool === 'erase') {
      const h = this.hit(wp);
      if (h && h.kind !== 'room') {
        this.store.checkpoint();
        removeSelection(this.store, [h]);
        this.select(null);
        this.store.emit();
      }
    } else {
      this.pressSelect(wp, e.shiftKey);
    }
  }

  /** Extrémités d'une coupe tracée de a à b, orientée pour regarder vers le point `toward`. */
  private sectionEnds(a: Pt, b: Pt, toward: Pt): [Pt, Pt] {
    // sens du regard = gauche du trajet a → b à l'écran : v = (u.y, -u.x)
    const side = (toward.x - a.x) * (b.y - a.y) - (toward.y - a.y) * (b.x - a.x);
    return side >= 0 ? [a, b] : [b, a];
  }

  /** Hauteur d'un escalier : jusqu'au sol du niveau supérieur s'il existe. */
  private stairsHeight(): number {
    const level = this.store.level;
    const above = this.store.doc.levels
      .filter((l) => l.elevation > level.elevation)
      .sort((a, b) => a.elevation - b.elevation)[0];
    return round(above ? above.elevation - level.elevation : level.height + 0.2, 3);
  }

  private pressSelect(wp: Pt, shift: boolean): void {
    // orientation d'une photo
    if (this.sel?.kind === 'photo') {
      const ph = this.store.photo(this.sel.id);
      if (ph) {
        const h = this.photoHandle(ph);
        if (Math.hypot(h.x - wp.x, h.y - wp.y) * this.scale <= 8) {
          this.drag = { kind: 'photodir', photo: ph, moved: false };
          return;
        }
      }
    }
    const sh = this.sectionHandleAt(wp);
    if (sh) {
      this.drag = { kind: 'secEnd', ...sh, moved: false };
      return;
    }
    // poignée de rotation
    if (this.sel?.kind === 'item') {
      const it = this.store.item(this.sel.id);
      if (it) {
        const h = this.rotHandle(it);
        if (Math.hypot(h.x - wp.x, h.y - wp.y) <= 9 / this.scale) {
          this.drag = { kind: 'rotate', item: it, moved: false };
          return;
        }
      }
    }
    const handle = this.handleAt(wp);
    if (handle) {
      this.drag = { kind: 'refs', refs: coincident(this.store.level, handle.wall[handle.end]), moved: false };
      return;
    }
    const h = this.hit(wp);
    if (shift) {
      // Maj+clic : ajoute / retire de la sélection ; Maj+glisser dans le vide : ajoute une zone
      if (h) {
        this.select(
          this.selection.some((s) => same(s, h)) ? this.selection.filter((s) => !same(s, h)) : [...this.selection, h],
        );
      } else {
        this.drag = { kind: 'marquee', start: wp, end: wp, add: true };
      }
      return;
    }
    if (!h) {
      this.drag = { kind: 'marquee', start: wp, end: wp, add: false };
      return;
    }
    const inSel = this.selection.some((s) => same(s, h));
    if (!inSel) this.select(h);
    if (h.kind === 'room') return;
    if (h.kind === 'opening' && !(inSel && this.selection.length > 1)) {
      this.drag = { kind: 'opening', o: this.store.opening(h.id)!, moved: false };
      return;
    }
    if (h.kind === 'dim' && !(inSel && this.selection.length > 1)) {
      this.drag = { kind: 'dim', d: this.store.dimension(h.id)!, moved: false };
      return;
    }
    const ms = movers(this.store, this.selection);
    const single = this.selection.length === 1 && h.kind === 'item' ? this.store.item(h.id) : undefined;
    this.drag = { kind: 'move', movers: ms, orig: ms.map((m) => ({ ...m.get() })), start: wp, moved: false, single };
  }

  private move(e: PointerEvent): void {
    const wp = this.world(e);
    this.altKey = e.altKey;
    const d = this.drag;
    const begin = (dr: { moved: boolean }) => {
      if (!dr.moved) {
        this.store.checkpoint();
        dr.moved = true;
      }
    };
    if (d?.kind === 'pan') {
      this.ox = d.ox + e.clientX - d.sx;
      this.oy = d.oy + e.clientY - d.sy;
    } else if (d?.kind === 'refs') {
      begin(d);
      const p = this.snap(
        wp,
        false,
        d.refs.map((r) => r.wall[r.end]),
      );
      d.refs.forEach((r) => (r.wall[r.end] = { ...p }));
      this.clampOpenings();
      this.store.emit();
    } else if (d?.kind === 'move') {
      const dx0 = wp.x - d.start.x;
      const dy0 = wp.y - d.start.y;
      if (!d.moved && Math.hypot(dx0, dy0) * this.scale < 3) return;
      begin(d);
      if (d.single) {
        // un seul objet : il se plaque contre les murs comme à la pose
        const it = d.single;
        const pos = this.placeItem({ x: d.orig[0].x + dx0, y: d.orig[0].y + dy0 }, it.type, it.w, it.d, it.rot);
        it.x = pos.x;
        it.y = pos.y;
        it.rot = pos.rot;
      } else {
        const s = this.step;
        const dx = this.snapping ? round(Math.round(dx0 / s) * s) : round(dx0, 3);
        const dy = this.snapping ? round(Math.round(dy0 / s) * s) : round(dy0, 3);
        d.movers.forEach((m, i) => m.set({ x: round(d.orig[i].x + dx), y: round(d.orig[i].y + dy) }));
      }
      this.clampOpenings();
      this.store.emit();
    } else if (d?.kind === 'rotate') {
      begin(d);
      // la poignée est devant l'objet (+y local)
      let deg = (Math.atan2(wp.y - d.item.y, wp.x - d.item.x) * 180) / Math.PI - 90;
      if (!e.shiftKey) deg = Math.round(deg / 15) * 15;
      d.item.rot = round(((deg % 360) + 360) % 360, 2);
      this.store.emit();
    } else if (d?.kind === 'photodir') {
      begin(d);
      let deg = (Math.atan2(wp.x - d.photo.p.x, -(wp.y - d.photo.p.y)) * 180) / Math.PI;
      if (!e.shiftKey) deg = Math.round(deg / 15) * 15;
      d.photo.dir = round(((deg % 360) + 360) % 360, 2);
      this.store.emit();
    } else if (d?.kind === 'secEnd') {
      begin(d);
      d.sec[d.end] = this.snap(wp, e.shiftKey);
      this.store.emit();
    } else if (d?.kind === 'dim') {
      begin(d);
      d.d.offset = this.offsetFor(d.d.a, d.d.b, wp);
      this.store.emit();
    } else if (d?.kind === 'opening') {
      const w = this.store.wall(d.o.wallId);
      if (w) {
        begin(d);
        d.o.pos = round(Math.round(this.proj(w, wp).along / 0.05) * 0.05, 3);
        clampOpening(w, d.o);
        this.store.emit();
      }
    } else if (d?.kind === 'marquee') {
      d.end = wp;
    } else if (d?.kind === 'bg') {
      const bg = this.store.level.background;
      if (bg) {
        begin(d);
        bg.x = round(d.ox + wp.x - d.start.x, 3);
        bg.y = round(d.oy + wp.y - d.start.y, 3);
        this.store.emit();
      }
    } else {
      this.cursor =
        this.tool === 'item' || this.tool === 'calibrate' || (this.tool === 'section' && this.secB)
          ? wp
          : this.snap(wp, e.shiftKey);
      this.preview = this.tool === 'door' || this.tool === 'window' ? this.nearestWall(wp) : null;
    }
    this.invalidate();
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    if (d?.kind === 'marquee') {
      const moved = Math.hypot(d.end.x - d.start.x, d.end.y - d.start.y) * this.scale > 3;
      if (!moved) {
        if (!d.add) this.select(null);
      } else {
        const x0 = Math.min(d.start.x, d.end.x);
        const x1 = Math.max(d.start.x, d.end.x);
        const y0 = Math.min(d.start.y, d.end.y);
        const y1 = Math.max(d.start.y, d.end.y);
        const inside = (p: Pt) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        const l = this.store.level;
        const found: SelItem[] = [
          ...l.walls.filter((w) => inside(w.a) && inside(w.b)).map((w) => ({ kind: 'wall' as const, id: w.id })),
          ...l.items.filter((i) => inside(i)).map((i) => ({ kind: 'item' as const, id: i.id })),
          ...l.dimensions
            .filter((dm) => inside(dm.a) && inside(dm.b))
            .map((dm) => ({ kind: 'dim' as const, id: dm.id })),
          ...l.photos.filter((ph) => inside(ph.p)).map((ph) => ({ kind: 'photo' as const, id: ph.id })),
        ];
        const base = d.add ? this.selection : [];
        this.select([...base, ...found.filter((f) => !base.some((b) => same(b, f)))]);
      }
    }
    this.drag = null;
    this.guides = [];
    this.invalidate();
    this.canvas.releasePointerCapture(e.pointerId);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const before = this.world(e);
    this.scale = Math.min(400, Math.max(8, this.scale * Math.exp(-e.deltaY * 0.0015)));
    const r = this.canvas.getBoundingClientRect();
    this.ox = e.clientX - r.left - before.x * this.scale;
    this.oy = e.clientY - r.top - before.y * this.scale;
    this.invalidate();
  }

  private endChain(): void {
    this.dimA = this.dimB = null;
    this.secA = this.secB = null;
    this.calA = null;
    this.start = null;
    this.typed = '';
    this.guides = [];
    this.invalidate();
  }

  private typedLength(): number {
    const v = parseFloat(this.typed);
    if (!isFinite(v) || v <= 0) return 0;
    return this.typed.includes('.') ? v : v / 100;
  }

  private commitTyped(): void {
    const len = this.typedLength();
    if (!this.start || !this.cursor || !len) return;
    const dx = this.cursor.x - this.start.x;
    const dy = this.cursor.y - this.start.y;
    const l = Math.hypot(dx, dy) || 1;
    const p = { x: round(this.start.x + (dx / l) * len), y: round(this.start.y + (dy / l) * len) };
    this.store.checkpoint();
    this.store.addWall(this.start, p);
    this.store.emit();
    this.start = p;
    this.typed = '';
    this.invalidate();
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    this.invalidate();
  }

  // ---------- rendu ----------

  private draw(): void {
    const { ctx, canvas } = this;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    this.drawBackground();
    this.drawGrid(W, H);

    const level = this.store.level;
    const below = this.store.levelBelow;
    if (below) this.drawGhost(below);
    const rooms = roomsOf(this.store);
    this.placed = [];
    for (const r of rooms) this.drawRoom(r);
    this.drawFocus();
    for (const w of level.walls) this.drawWall(w, false);
    for (const o of level.openings) this.drawOpening(o);
    for (const w of level.walls) if (this.isSelected('wall', w.id)) this.drawWall(w, true);
    for (const it of level.items) this.drawItem(it);
    if (this.sel?.kind === 'wall') {
      const w = this.store.wall(this.sel.id);
      if (w) for (const end of ['a', 'b'] as const) this.dot(w[end], 6, '#fff', COLORS.sel);
    }
    const mode = this.store.doc.settings.autoDims;
    const auto = mode !== 'none' ? autoDimsFor(level, rooms, mode, this.store.version) : null;
    for (const w of level.walls) if (!auto?.covered.has(w.id)) this.drawDimension(w);
    for (const d of level.dimensions) this.drawManualDim(d, this.isSelected('dim', d.id));
    if (auto) for (const d of auto.dims) this.drawManualDim(d, false, false, true);
    for (const r of rooms) this.drawRoomLabel(r);
    for (const sec of this.store.doc.sections) this.drawSection(sec, this.isSelected('section', sec.id));
    const nums = photoNumbers(this.store.doc);
    for (const ph of level.photos) this.drawPhoto(ph, nums.get(ph.id) ?? 0);
    this.drawTools();
    this.drawLegend(W);
    this.drawNorth(W);
  }

  private drawBackground(): void {
    const bg = this.store.level.background;
    if (!bg) return;
    const src = this.store.images[bg.imageId];
    if (!src) return;
    let img = this.images.get(bg.imageId);
    if (!img) {
      img = new Image();
      img.onload = () => this.invalidate();
      img.src = src;
      this.images.set(bg.imageId, img);
    }
    if (!img.complete) return;
    const p = this.screen({ x: bg.x, y: bg.y });
    this.ctx.save();
    this.ctx.globalAlpha = bg.opacity;
    this.ctx.drawImage(img, p.x, p.y, bg.pw * bg.mpp * this.scale, bg.ph * bg.mpp * this.scale);
    this.ctx.restore();
  }

  /** Murs du niveau inférieur en transparence, pour superposer les étages. */
  private drawGhost(level: Level): void {
    const { ctx } = this;
    ctx.fillStyle = COLORS.ghost;
    for (const w of level.walls) {
      this.path(wallPolygon(level, w).map((p) => this.screen(p)));
      ctx.fill();
    }
    for (const it of level.items) {
      if (it.type !== 'stairs') continue;
      this.path(itemCorners(it).map((p) => this.screen(p)));
      ctx.strokeStyle = COLORS.ghost;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private drawRoom(r: Room): void {
    const { ctx } = this;
    const selected = this.isSelected('room', r.id);
    this.path(r.inner.map((p) => this.screen(p)));
    ctx.fillStyle = selected ? COLORS.roomSel : (floorById(r.style?.floor)?.tint ?? COLORS.room);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawRoomLabel(r: Room): void {
    const xs = r.inner.map((p) => p.x * this.scale);
    const ys = r.inner.map((p) => p.y * this.scale);
    if (Math.max(...xs) - Math.min(...xs) < 60 || Math.max(...ys) - Math.min(...ys) < 36) return;
    const { ctx } = this;
    const c = this.screen(r.label);
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (r.name) {
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(r.name, c.x, c.y - 8);
    }
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`${r.area.toFixed(2)} m²`, c.x, c.y + (r.name ? 8 : 0));
  }

  /** Dessine des formes de symbole dans le repère d'un objet. */
  private drawShapes(shapes: Shape[], at: Pt, rotDeg: number, ink: string, alpha = 1, dashed = false): void {
    const { ctx } = this;
    const c = this.screen(at);
    const rad = (rotDeg * Math.PI) / 180;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(rad);
    ctx.scale(this.scale, this.scale);
    ctx.lineWidth = 1.2 / this.scale;
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([4 / this.scale, 3 / this.scale]);
    const texts: Extract<Shape, { t: 'text' }>[] = [];
    for (const s of shapes) {
      ctx.beginPath();
      if (s.t === 'text') {
        texts.push(s);
        continue;
      }
      if (s.t === 'circle') ctx.arc(s.c.x, s.c.y, s.r, 0, Math.PI * 2);
      else s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (s.t === 'poly') ctx.closePath();
      const fill = s.t === 'line' ? 'none' : (s.fill ?? 'none');
      if (fill !== 'none') {
        ctx.fillStyle = fill === 'ink' ? ink : '#ffffff';
        ctx.fill();
      }
      ctx.stroke();
    }
    ctx.restore();
    // texte toujours horizontal, en pixels écran
    for (const s of texts) {
      const px = s.size * this.scale;
      if (px < 7) continue;
      const wx = at.x + s.c.x * Math.cos(rad) - s.c.y * Math.sin(rad);
      const wy = at.y + s.c.x * Math.sin(rad) + s.c.y * Math.cos(rad);
      const p = this.screen({ x: wx, y: wy });
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink;
      ctx.font = `bold ${Math.min(px, 14)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.s, p.x, p.y);
      ctx.restore();
    }
  }

  private drawItem(it: Item): void {
    const selected = this.isSelected('item', it.id);
    const st = statusOf(it);
    this.drawShapes(
      symbol(it.type, it.w, it.d),
      it,
      it.rot,
      selected ? COLORS.sel : ITEM_INK[st],
      1,
      st === 'demolish',
    );
    if (selected) {
      const { ctx } = this;
      this.path(itemCorners(it, 3 / this.scale).map((p) => this.screen(p)));
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (this.sel) {
        const h = this.rotHandle(it);
        const front = this.screen({ x: it.x, y: it.y });
        const hp = this.screen(h);
        ctx.beginPath();
        ctx.moveTo(front.x, front.y);
        ctx.lineTo(hp.x, hp.y);
        ctx.strokeStyle = 'rgba(47,123,255,0.5)';
        ctx.stroke();
        this.dot(h, 6, '#fff', COLORS.sel);
      }
    }
  }

  private drawManualDim(d: Dimension, selected: boolean, ghost = false, auto = false): void {
    const g = this.dimGeom(d);
    const { ctx } = this;
    const sgn = d.offset >= 0 ? 1 : -1;
    const gap = 0.05 * sgn;
    const over = 0.12 * sgn;
    const s = (p: Pt) => this.screen(p);
    ctx.save();
    ctx.strokeStyle = selected ? COLORS.sel : auto ? COLORS.autoDim : COLORS.dim;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.globalAlpha = ghost ? 0.6 : 1;
    ctx.lineWidth = selected ? 2 : auto ? 1 : 1.2;
    // lignes d'attache
    for (const [pt, q] of [
      [d.a, g.p0],
      [d.b, g.p1],
    ] as [Pt, Pt][]) {
      const a = s({ x: pt.x + g.n.x * gap, y: pt.y + g.n.y * gap });
      const b = s({ x: q.x + g.n.x * over, y: q.y + g.n.y * over });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // ligne de cote + repères obliques
    const a = s(g.p0);
    const b = s(g.p1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const tick = 5;
    const ux = (b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    const uy = (b.y - a.y) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.moveTo(p.x - (ux - uy) * tick, p.y - (uy + ux) * tick);
      ctx.lineTo(p.x + (ux - uy) * tick, p.y + (uy + ux) * tick);
      ctx.stroke();
    }
    // valeur, éloignée de la ligne si elle chevauche une valeur déjà placée
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
    ctx.font = auto ? '11px system-ui, sans-serif' : 'bold 12px system-ui, sans-serif';
    const label = `${g.len.toFixed(2)} m`;
    const tw = ctx.measureText(label).width + 4;
    const th = 13;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const c = Math.abs(Math.cos(ang));
    const sn = Math.abs(Math.sin(ang));
    // au-dessus de la ligne, sinon au-dessous, puis un cran plus loin de chaque côté
    const lifts = [3, -3 - th, 3 + th, -3 - 2 * th];
    let lift = 3;
    for (const [k, l] of lifts.entries()) {
      const cx = mx + Math.sin(ang) * (l + th / 2);
      const cy = my - Math.cos(ang) * (l + th / 2);
      const hw = (c * tw + sn * th) / 2;
      const hh = (sn * tw + c * th) / 2;
      const box = { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
      const hit = this.placed.some((q) => q.x0 < box.x1 && box.x0 < q.x1 && q.y0 < box.y1 && box.y0 < q.y1);
      if (!hit || k === lifts.length - 1) {
        if (!ghost) this.placed.push(box);
        lift = l;
        break;
      }
    }
    ctx.translate(mx, my);
    ctx.rotate(ang);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, 0, -lift);
    ctx.restore();
  }

  /** Ligne de coupe : trait mixte, flèches dans le sens du regard, lettre à chaque bout. */
  private drawSection(sec: Section, selected: boolean, ghost = false): void {
    const { ctx } = this;
    const a = this.screen(sec.a);
    const b = this.screen(sec.b);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const v = { x: u.y, y: -u.x };
    const color = selected ? COLORS.sel : COLORS.section;
    ctx.save();
    ctx.globalAlpha = ghost ? 0.6 : 1;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([14, 4, 2, 4]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 3.5;
    const end = Math.min(16, len / 3);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x + u.x * end, a.y + u.y * end);
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - u.x * end, b.y - u.y * end);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [p, sgn] of [
      [a, -1],
      [b, 1],
    ] as [Pt, number][]) {
      const tip = { x: p.x + v.x * 18, y: p.y + v.y * 18 };
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tip.x + v.x * 2, tip.y + v.y * 2);
      ctx.lineTo(tip.x - v.x * 7 + u.x * 5, tip.y - v.y * 7 + u.y * 5);
      ctx.lineTo(tip.x - v.x * 7 - u.x * 5, tip.y - v.y * 7 - u.y * 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillText(sec.name, p.x + u.x * sgn * 12 + v.x * 8, p.y + u.y * sgn * 12 + v.y * 8);
    }
    ctx.restore();
    if (selected && this.sel) {
      this.dot(sec.a, 5, '#fff', COLORS.sel);
      this.dot(sec.b, 5, '#fff', COLORS.sel);
    }
  }

  /** Repère photo numéroté, avec le cône de prise de vue. */
  private drawPhoto(ph: Photo, num: number): void {
    const { ctx } = this;
    const c = this.screen(ph.p);
    const selected = this.isSelected('photo', ph.id);
    ctx.save();
    if (ph.dir !== undefined) {
      const ang = ((ph.dir - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.arc(c.x, c.y, 34, ang - 0.5, ang + 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(232,131,58,0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,131,58,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c.x, c.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = selected ? COLORS.sel : COLORS.photo;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), c.x, c.y + 0.5);
    ctx.restore();
    if (selected && this.sel) {
      const h = this.photoHandle(ph);
      const hp = this.screen(h);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(hp.x, hp.y);
      ctx.strokeStyle = 'rgba(47,123,255,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      this.dot(h, 5, '#fff', COLORS.sel);
    }
  }

  /** Mur ou façade affiché dans le volet des élévations. */
  private drawFocus(): void {
    const f = this.focus;
    if (!f) return;
    const { ctx } = this;
    const a = this.screen(f.a);
    const b = this.screen(f.b);
    ctx.save();
    ctx.strokeStyle = COLORS.focus;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.fillStyle = COLORS.focus;
    for (const t of [0.25, 0.5, 0.75]) {
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const tip = { x: p.x - f.v.x * 9, y: p.y - f.v.y * 9 };
      const tail = { x: p.x - f.v.x * 30, y: p.y - f.v.y * 30 };
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - f.v.x * 8 - f.v.y * 5, tip.y - f.v.y * 8 + f.v.x * 5);
      ctx.lineTo(tip.x - f.v.x * 8 + f.v.y * 5, tip.y - f.v.y * 8 - f.v.x * 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Légende des phases, en haut à droite (à gauche de la flèche du nord). */
  private drawLegend(W: number): void {
    const level = this.store.level;
    const used = new Set([...level.walls.map(statusOf), ...level.items.map(statusOf)]);
    if (used.size <= 1 && !used.has('demolish') && !used.has('new')) return;
    const { ctx } = this;
    const items: [Status, string][] = [
      ['existing', 'Existant'],
      ['demolish', 'À démolir'],
      ['new', 'À construire'],
    ];
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const y = 34;
    let x = W - 66;
    const widths = items.map(([, label]) => ctx.measureText(label).width);
    const total = widths.reduce((a, w) => a + w + 32, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x - total - 4, y - 12, total + 8, 24);
    for (const [i, [st, label]] of items.reverse().entries()) {
      x -= widths[items.length - 1 - i];
      ctx.fillStyle = COLORS.text;
      ctx.fillText(label, x, y);
      x -= 18;
      ctx.fillStyle = STATUS_COLORS[st];
      ctx.fillRect(x, y - 6, 12, 12);
      x -= 14;
    }
  }

  private drawNorth(W: number): void {
    const { ctx } = this;
    const cx = W - 34;
    const cy = 34;
    const r = 18;
    const a = (this.store.doc.settings.north * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = '#9aa1ad';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(a);
    ctx.fillStyle = '#d9473f';
    ctx.beginPath();
    ctx.moveTo(0, -r + 3);
    ctx.lineTo(6, 4);
    ctx.lineTo(0, 0);
    ctx.lineTo(-6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 11);
    ctx.restore();
  }

  private drawGrid(W: number, H: number): void {
    const { ctx } = this;
    const lines = (step: number, color: string) => {
      const px = step * this.scale;
      if (px < 8) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = ((this.ox % px) + px) % px; x < W; x += px) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, H);
      }
      for (let y = ((this.oy % px) + px) % px; y < H; y += px) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
      }
      ctx.stroke();
    };
    const minor = this.gridStep && this.gridStep < 1 ? this.gridStep : 0.1;
    lines(minor, COLORS.gridMinor);
    lines(1, COLORS.gridMajor);
  }

  private wallPoly(w: Wall): Pt[] {
    return wallPolygon(this.store.level, w).map((p) => this.screen(p));
  }

  private path(pts: Pt[]): void {
    this.ctx.beginPath();
    pts.forEach((p, i) => (i ? this.ctx.lineTo(p.x, p.y) : this.ctx.moveTo(p.x, p.y)));
    this.ctx.closePath();
  }

  private drawWall(w: Wall, selected: boolean): void {
    const { ctx } = this;
    this.path(this.wallPoly(w));
    if (selected) {
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 3;
      ctx.stroke();
      return;
    }
    const st = statusOf(w);
    ctx.fillStyle = STATUS_COLORS[st];
    ctx.fill();
    if (st === 'demolish') {
      // hachures diagonales + contour
      const pts = this.wallPoly(w);
      ctx.save();
      this.path(pts);
      ctx.clip();
      ctx.strokeStyle = '#3a3f4b';
      ctx.lineWidth = 1;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x0 = Math.min(...xs) - 10;
      const x1 = Math.max(...xs) + 10;
      const y0 = Math.min(...ys) - 10;
      const y1 = Math.max(...ys) + 10;
      ctx.beginPath();
      for (let k = x0 - (y1 - y0); k < x1; k += 7) {
        ctx.moveTo(k, y1);
        ctx.lineTo(k + (y1 - y0), y0);
      }
      ctx.stroke();
      ctx.restore();
      this.path(pts);
      ctx.strokeStyle = '#3a3f4b';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private openingRect(o: Opening, w: Wall, extra: number, depth: number): Pt[] {
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };
    const c = { x: w.a.x + d.x * o.pos, y: w.a.y + d.y * o.pos };
    const hw = o.width / 2 + extra;
    const ht = depth / 2;
    return [
      { x: c.x - d.x * hw + n.x * ht, y: c.y - d.y * hw + n.y * ht },
      { x: c.x + d.x * hw + n.x * ht, y: c.y + d.y * hw + n.y * ht },
      { x: c.x + d.x * hw - n.x * ht, y: c.y + d.y * hw - n.y * ht },
      { x: c.x - d.x * hw - n.x * ht, y: c.y - d.y * hw - n.y * ht },
    ].map((p) => this.screen(p));
  }

  private drawOpening(o: Opening): void {
    const w = this.store.wall(o.wallId);
    if (!w) return;
    const { ctx } = this;
    const selected = this.isSelected('opening', o.id);
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };

    this.path(this.openingRect(o, w, 0, w.thickness + 0.002));
    ctx.fillStyle = COLORS.hole;
    ctx.fill();

    ctx.strokeStyle = selected ? COLORS.sel : COLORS.wall;
    ctx.lineWidth = selected ? 2.5 : 1.5;
    if (o.kind === 'window') {
      this.path(this.openingRect(o, w, 0, w.thickness));
      ctx.stroke();
      const mid = this.openingRect(o, w, 0, 0.01);
      ctx.beginPath();
      ctx.moveTo(mid[0].x, mid[0].y);
      ctx.lineTo(mid[1].x, mid[1].y);
      ctx.stroke();
    } else {
      const hinge = this.screen({ x: w.a.x + d.x * (o.pos - o.width / 2), y: w.a.y + d.y * (o.pos - o.width / 2) });
      const tip = this.screen({
        x: w.a.x + d.x * (o.pos - o.width / 2) + n.x * o.width,
        y: w.a.y + d.y * (o.pos - o.width / 2) + n.y * o.width,
      });
      const a0 = Math.atan2(d.y, d.x);
      ctx.beginPath();
      ctx.moveTo(hinge.x, hinge.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(hinge.x, hinge.y, o.width * this.scale, a0, a0 + Math.PI / 2, false);
      ctx.stroke();
    }
  }

  private drawDimension(w: Wall): void {
    const a = this.screen(w.a);
    const b = this.screen(w.b);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 40) return;
    const { ctx } = this;
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    let off = (w.thickness * this.scale) / 2 + 12;
    if (ang > Math.PI / 2 || ang < -Math.PI / 2) {
      ang += Math.PI;
      off = -off;
    }
    ctx.save();
    ctx.translate((a.x + b.x) / 2 + n.x * off, (a.y + b.y) / 2 + n.y * off);
    ctx.rotate(ang);
    ctx.fillStyle = COLORS.text;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${wallLength(w).toFixed(2)} m`, 0, 0);
    ctx.restore();
  }

  private dot(p: Pt, r: number, fill: string, stroke: string): void {
    const s = this.screen(p);
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawTools(): void {
    const { ctx } = this;
    // guides d'alignement
    if (this.guides.length) {
      ctx.save();
      ctx.strokeStyle = COLORS.guide;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      for (const [a, b] of this.guides) {
        const p = this.screen(a);
        const q = this.screen(b);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.tool === 'wall' && this.cursor) {
      this.dot(this.cursor, 4, COLORS.sel, '#fff');
      if (this.start) {
        const typedLen = this.typedLength();
        let end = this.cursor;
        if (typedLen) {
          const dx = end.x - this.start.x;
          const dy = end.y - this.start.y;
          const l = Math.hypot(dx, dy) || 1;
          end = { x: this.start.x + (dx / l) * typedLen, y: this.start.y + (dy / l) * typedLen };
        }
        const a = this.screen(this.start);
        const b = this.screen(end);
        ctx.strokeStyle = COLORS.preview;
        ctx.lineWidth = DEFAULTS.thickness * this.scale;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const len = Math.hypot(end.x - this.start.x, end.y - this.start.y);
        const label = this.typed ? `${this.typed} → ${typedLen.toFixed(2)} m` : `${len.toFixed(2)} m`;
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillStyle = COLORS.sel;
        ctx.textAlign = 'left';
        ctx.fillText(label, b.x + 12, b.y - 12);
      }
    }
    if (this.tool === 'dimension' && this.cursor) {
      this.dot(this.cursor, 4, COLORS.dim, '#fff');
      if (this.dimA) {
        const b = this.dimB ?? this.cursor;
        const off = this.dimB ? this.offsetFor(this.dimA, this.dimB, this.cursor) : 0;
        if (Math.hypot(b.x - this.dimA.x, b.y - this.dimA.y) > 1e-3) {
          this.drawManualDim({ id: '', a: this.dimA, b, offset: off }, false, true);
        }
      }
    }
    if (this.tool === 'section' && this.cursor) {
      this.dot(this.cursor, 4, COLORS.section, '#fff');
      if (this.secA) {
        const b = this.secB ?? this.cursor;
        if (Math.hypot(b.x - this.secA.x, b.y - this.secA.y) > 1e-3) {
          // tant que le 2e point n'est pas posé, on regarde « vers le haut » de l'écran par défaut
          const toward = this.secB ? this.cursor : { x: (this.secA.x + b.x) / 2, y: Math.min(this.secA.y, b.y) - 1 };
          const [a, bb] = this.sectionEnds(this.secA, b, toward);
          this.drawSection({ id: '', name: '', a, b: bb }, false, true);
        }
      }
    }
    if (this.tool === 'calibrate' && this.cursor) {
      this.dot(this.cursor, 4, COLORS.guide, '#fff');
      if (this.calA) {
        const a = this.screen(this.calA);
        const b = this.screen(this.cursor);
        ctx.strokeStyle = COLORS.guide;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        this.dot(this.calA, 4, COLORS.guide, '#fff');
      }
    }
    if (this.tool === 'item' && this.cursor) {
      const e = catalogEntry(this.itemType);
      const pos = this.placeItem(this.cursor, e.type, e.w, e.d, this.previewRot);
      this.drawShapes(symbol(e.type, e.w, e.d), pos, pos.rot, COLORS.sel, 0.75);
    }
    if (this.preview && (this.tool === 'door' || this.tool === 'window')) {
      const { wall, pos } = this.preview;
      const d = DEFAULTS[this.tool];
      const o: Opening = {
        id: '',
        wallId: wall.id,
        pos,
        width: d.width,
        height: d.height,
        sill: d.sill,
        kind: this.tool,
      };
      clampOpening(wall, o);
      this.path(this.openingRect(o, wall, 0, wall.thickness));
      ctx.fillStyle = COLORS.preview;
      ctx.fill();
    }
    if (this.drag?.kind === 'marquee') {
      const a = this.screen(this.drag.start);
      const b = this.screen(this.drag.end);
      ctx.fillStyle = 'rgba(47,123,255,0.08)';
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.setLineDash([]);
    }
  }
}
