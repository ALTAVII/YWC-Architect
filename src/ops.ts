import { Dimension, Item, Opening, Pt, RoomLabel, Store, Wall, coincident, uid } from './model';
import { pointInPoly, roomsOf } from './rooms';

export type SelKind = 'wall' | 'opening' | 'room' | 'dim' | 'item' | 'section' | 'photo';
export interface SelItem {
  kind: SelKind;
  id: string;
}

/** Un point déplaçable du plan (extrémité de mur, centre d'objet, bout de cote, étiquette, coupe, photo). */
export interface Mover {
  key: string;
  get(): Pt;
  set(p: Pt): void;
}

const round = (v: number): number => Math.round(v * 1e4) / 1e4;

/**
 * Points à déplacer avec la sélection. Les murs non sélectionnés raccordés suivent
 * (ils s'étirent) pour ne pas casser les jonctions.
 */
export function movers(store: Store, sel: SelItem[]): Mover[] {
  const level = store.level;
  const out = new Map<string, Mover>();
  const wallIds = new Set(sel.filter((s) => s.kind === 'wall').map((s) => s.id));

  for (const w of level.walls) {
    if (!wallIds.has(w.id)) continue;
    for (const end of ['a', 'b'] as const) {
      for (const r of coincident(level, w[end])) {
        out.set(`w:${r.wall.id}:${r.end}`, {
          key: `w:${r.wall.id}:${r.end}`,
          get: () => r.wall[r.end],
          set: (p) => (r.wall[r.end] = p),
        });
      }
    }
  }
  for (const s of sel) {
    if (s.kind === 'item') {
      const it = store.item(s.id);
      if (it)
        out.set(`i:${it.id}`, {
          key: `i:${it.id}`,
          get: () => ({ x: it.x, y: it.y }),
          set: (p) => ((it.x = p.x), (it.y = p.y)),
        });
    } else if (s.kind === 'dim') {
      const d = store.dimension(s.id);
      if (d) {
        out.set(`d:${d.id}:a`, { key: `d:${d.id}:a`, get: () => d.a, set: (p) => (d.a = p) });
        out.set(`d:${d.id}:b`, { key: `d:${d.id}:b`, get: () => d.b, set: (p) => (d.b = p) });
      }
    } else if (s.kind === 'section') {
      const sec = store.section(s.id);
      if (sec) {
        out.set(`s:${sec.id}:a`, { key: `s:${sec.id}:a`, get: () => sec.a, set: (p) => (sec.a = p) });
        out.set(`s:${sec.id}:b`, { key: `s:${sec.id}:b`, get: () => sec.b, set: (p) => (sec.b = p) });
      }
    } else if (s.kind === 'photo') {
      const ph = store.photo(s.id);
      if (ph) out.set(`p:${ph.id}`, { key: `p:${ph.id}`, get: () => ph.p, set: (p) => (ph.p = p) });
    }
  }
  // étiquettes des pièces dont tous les murs sont sélectionnés
  for (const room of roomsOf(store)) {
    if (!room.wallIds.every((id) => wallIds.has(id))) continue;
    for (const l of level.labels) {
      if (pointInPoly(l.p, room.poly))
        out.set(`l:${l.id}`, { key: `l:${l.id}`, get: () => l.p, set: (p) => (l.p = p) });
    }
  }
  return [...out.values()];
}

/** Applique une transformation de points à la sélection (déplacement, symétrie, rotation). */
function transform(store: Store, sel: SelItem[], f: (p: Pt) => Pt, rot: (r: number) => number): void {
  for (const m of movers(store, sel)) {
    const p = f(m.get());
    m.set({ x: round(p.x), y: round(p.y) });
  }
  const norm = (r: number) => Math.round((((r % 360) + 360) % 360) * 100) / 100;
  for (const s of sel) {
    if (s.kind === 'item') {
      const it = store.item(s.id);
      if (it) it.rot = norm(rot(it.rot));
    } else if (s.kind === 'photo') {
      // même convention d'angle que les objets
      const ph = store.photo(s.id);
      if (ph && ph.dir !== undefined) ph.dir = norm(rot(ph.dir));
    }
  }
}

function center(store: Store, sel: SelItem[]): Pt | null {
  const pts = movers(store, sel).map((m) => m.get());
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Symétrie : 'x' = gauche/droite, 'y' = haut/bas, autour du centre de la sélection. */
export function mirror(store: Store, sel: SelItem[], axis: 'x' | 'y'): void {
  const c = center(store, sel);
  if (!c) return;
  if (axis === 'x')
    transform(
      store,
      sel,
      (p) => ({ x: 2 * c.x - p.x, y: p.y }),
      (r) => -r,
    );
  else
    transform(
      store,
      sel,
      (p) => ({ x: p.x, y: 2 * c.y - p.y }),
      (r) => 180 - r,
    );
}

/** Rotation de 90° (sens horaire à l'écran) autour du centre de la sélection. */
export function rotate90(store: Store, sel: SelItem[]): void {
  const c = center(store, sel);
  if (!c) return;
  transform(
    store,
    sel,
    (p) => ({ x: c.x - (p.y - c.y), y: c.y + (p.x - c.x) }),
    (r) => r + 90,
  );
}

export function removeSelection(store: Store, sel: SelItem[]): void {
  for (const s of sel) {
    if (s.kind === 'wall') store.removeWall(s.id);
    else if (s.kind === 'opening') store.removeOpening(s.id);
    else if (s.kind === 'item') store.removeItem(s.id);
    else if (s.kind === 'dim') store.removeDimension(s.id);
    else if (s.kind === 'section') store.removeSection(s.id);
    else if (s.kind === 'photo') store.removePhoto(s.id);
  }
}

// ---------- presse-papiers ----------

export interface Clip {
  levelId: string;
  walls: Wall[];
  openings: Opening[];
  items: Item[];
  dimensions: Dimension[];
  labels: RoomLabel[];
}

export function copy(store: Store, sel: SelItem[]): Clip | null {
  const level = store.level;
  const wallIds = new Set(sel.filter((s) => s.kind === 'wall').map((s) => s.id));
  const pick = <T extends { id: string }>(list: T[], kind: SelKind) =>
    list.filter((x) => sel.some((s) => s.kind === kind && s.id === x.id)).map((x) => structuredClone(x));
  const clip: Clip = {
    levelId: level.id,
    walls: level.walls.filter((w) => wallIds.has(w.id)).map((w) => structuredClone(w)),
    openings: level.openings.filter((o) => wallIds.has(o.wallId)).map((o) => structuredClone(o)),
    items: pick(level.items, 'item'),
    dimensions: pick(level.dimensions, 'dim'),
    labels: [],
  };
  for (const room of roomsOf(store)) {
    if (!room.wallIds.every((id) => wallIds.has(id))) continue;
    for (const l of level.labels) if (pointInPoly(l.p, room.poly)) clip.labels.push(structuredClone(l));
  }
  const empty = !clip.walls.length && !clip.items.length && !clip.dimensions.length;
  return empty ? null : clip;
}

/** Colle le presse-papiers décalé de (dx, dy) ; retourne la nouvelle sélection. */
export function paste(store: Store, clip: Clip, dx: number, dy: number): SelItem[] {
  const level = store.level;
  const mv = (p: Pt): Pt => ({ x: round(p.x + dx), y: round(p.y + dy) });
  const sel: SelItem[] = [];
  const ids = new Map<string, string>();
  for (const w of clip.walls) {
    const nw: Wall = { ...structuredClone(w), id: uid(), a: mv(w.a), b: mv(w.b) };
    ids.set(w.id, nw.id);
    level.walls.push(nw);
    sel.push({ kind: 'wall', id: nw.id });
  }
  for (const o of clip.openings) {
    const wallId = ids.get(o.wallId);
    if (wallId) level.openings.push({ ...structuredClone(o), id: uid(), wallId });
  }
  for (const it of clip.items) {
    const ni: Item = { ...structuredClone(it), id: uid(), x: round(it.x + dx), y: round(it.y + dy) };
    level.items.push(ni);
    sel.push({ kind: 'item', id: ni.id });
  }
  for (const d of clip.dimensions) {
    const nd: Dimension = { ...structuredClone(d), id: uid(), a: mv(d.a), b: mv(d.b) };
    level.dimensions.push(nd);
    sel.push({ kind: 'dim', id: nd.id });
  }
  for (const l of clip.labels) level.labels.push({ ...structuredClone(l), id: uid(), p: mv(l.p) });
  return sel;
}
