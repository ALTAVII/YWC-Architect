import { Level, Pt, RoomLabel, Store, Wall, uid, wallDir, wallLength } from './model';

/** Face intérieure d'une pièce (segments alignés fusionnés) ; l'intérieur est du côté de la normale (-u.y, u.x). */
export interface RoomSide {
  a: Pt;
  b: Pt;
  /** murs qui portent cette face, dans l'ordre du trajet */
  wallIds: string[];
}

export interface Room {
  id: string;
  /** contour sur l'axe des murs */
  poly: Pt[];
  /** contour intérieur (épaisseurs de murs retirées) */
  inner: Pt[];
  /** surface au sol utile (m²) */
  area: number;
  /** périmètre intérieur (m) */
  perimeter: number;
  /** surface de murs à habiller, ouvertures déduites (m²) */
  wallArea: number;
  wallIds: string[];
  /** faces intérieures, dans l'ordre du contour */
  sides: RoomSide[];
  name: string;
  /** étiquette (nom, finitions) ancrée dans la pièce, s'il y en a une */
  style?: RoomLabel;
  /** point à l'intérieur de la pièce, pour l'étiquette */
  label: Pt;
}

interface Edge {
  u: number;
  v: number;
  wall: Wall;
  /** abscisses (m) de u et v le long du mur */
  tu: number;
  tv: number;
}

const key = (p: Pt): string => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;

export const signedArea = (poly: Pt[]): number => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
};

export function pointInPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Les murs sont coupés aux points où l'extrémité d'un autre mur les touche (jonctions en T). */
function buildEdges(project: Level): { pts: Pt[]; edges: Edge[] } {
  const index = new Map<string, number>();
  const pts: Pt[] = [];
  const node = (p: Pt): number => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = pts.length;
      pts.push({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 });
      index.set(k, i);
    }
    return i;
  };

  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const w of project.walls) {
    const L = wallLength(w);
    if (L < 1e-3) continue;
    const d = wallDir(w);
    const on: { t: number; p: Pt }[] = [
      { t: 0, p: w.a },
      { t: L, p: w.b },
    ];
    for (const o of project.walls) {
      if (o === w) continue;
      for (const p of [o.a, o.b]) {
        const vx = p.x - w.a.x;
        const vy = p.y - w.a.y;
        const t = vx * d.x + vy * d.y;
        const perp = -vx * d.y + vy * d.x;
        if (Math.abs(perp) < 2e-3 && t > 2e-3 && t < L - 2e-3) on.push({ t, p });
      }
    }
    on.sort((x, y) => x.t - y.t);
    for (let i = 0; i + 1 < on.length; i++) {
      const u = node(on[i].p);
      const v = node(on[i + 1].p);
      if (u === v) continue;
      const k = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ u, v, wall: w, tu: on[i].t, tv: on[i + 1].t });
    }
  }
  return { pts, edges };
}

/** Intersection des droites décalées vers l'intérieur de deux arêtes consécutives. */
function innerPolygon(poly: Pt[], walls: Wall[]): Pt[] {
  const n = poly.length;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
    const off = walls[i].thickness / 2;
    // intérieur à gauche de la direction pour un contour d'aire positive
    return { p: { x: p.x - u.y * off, y: p.y + u.x * off }, u };
  });
  return poly.map((_, i) => {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const cross = l1.u.x * l2.u.y - l1.u.y * l2.u.x;
    if (Math.abs(cross) < 1e-9) return { ...l2.p };
    const s = ((l2.p.x - l1.p.x) * l2.u.y - (l2.p.y - l1.p.y) * l2.u.x) / cross;
    return { x: l1.p.x + l1.u.x * s, y: l1.p.y + l1.u.y * s };
  });
}

/** Fusionne les arêtes consécutives alignées du contour (jonctions en T venant de l'extérieur de la pièce). */
function sidesOf(ring: Pt[], ids: string[]): RoomSide[] {
  const n = ring.length;
  const dir = (i: number): Pt | null => {
    const p = ring[i];
    const q = ring[(i + 1) % n];
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    return l < 1e-9 ? null : { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
  };
  // sommet i (entre l'arête i-1 et l'arête i) dans le prolongement
  const straight = (i: number): boolean => {
    const d0 = dir((i - 1 + n) % n);
    const d1 = dir(i);
    if (!d0 || !d1) return true;
    return Math.abs(d0.x * d1.y - d0.y * d1.x) < 1e-3 && d0.x * d1.x + d0.y * d1.y > 0;
  };
  let start = -1;
  for (let i = 0; i < n && start < 0; i++) if (!straight(i)) start = i;
  if (start < 0) return [];
  const sides: RoomSide[] = [];
  let cur: RoomSide | null = null;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (!cur || !straight(i)) {
      cur = { a: ring[i], b: ring[(i + 1) % n], wallIds: [ids[i]] };
      sides.push(cur);
    } else {
      cur.b = ring[(i + 1) % n];
      if (!cur.wallIds.includes(ids[i])) cur.wallIds.push(ids[i]);
    }
  }
  return sides.filter((sd) => Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y) > 1e-3);
}

/** Point à l'intérieur : milieu du plus large intervalle sur la ligne horizontale passant par le centroïde. */
function interiorPoint(poly: Pt[]): Pt {
  let cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
  const xs: number[] = [];
  const scan = (y: number) => {
    xs.length = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (a.y <= y !== b.y <= y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
  };
  scan(cy);
  if (xs.length < 2) {
    cy += 1e-3;
    scan(cy);
  }
  let best = -1;
  let bx = poly[0].x;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > best) {
      best = xs[i + 1] - xs[i];
      bx = (xs[i] + xs[i + 1]) / 2;
    }
  }
  return { x: bx, y: cy };
}

export function computeRooms(project: Level): Room[] {
  const { pts, edges: all } = buildEdges(project);

  // élagage des impasses (murs libres) : elles ne bordent aucune pièce
  let edges = all;
  for (;;) {
    const deg = new Map<number, number>();
    for (const e of edges) {
      deg.set(e.u, (deg.get(e.u) ?? 0) + 1);
      deg.set(e.v, (deg.get(e.v) ?? 0) + 1);
    }
    const kept = edges.filter((e) => deg.get(e.u)! > 1 && deg.get(e.v)! > 1);
    if (kept.length === edges.length) break;
    edges = kept;
  }
  if (!edges.length) return [];

  // demi-arêtes : 2i = u→v, 2i+1 = v→u
  const from = (h: number) => (h & 1 ? edges[h >> 1].v : edges[h >> 1].u);
  const to = (h: number) => (h & 1 ? edges[h >> 1].u : edges[h >> 1].v);
  const angle = (h: number) => {
    const a = pts[from(h)];
    const b = pts[to(h)];
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const out = new Map<number, number[]>();
  for (let h = 0; h < edges.length * 2; h++) {
    const list = out.get(from(h)) ?? [];
    list.push(h);
    out.set(from(h), list);
  }
  out.forEach((list) => list.sort((p, q) => angle(p) - angle(q)));

  const next = (h: number): number => {
    const list = out.get(to(h))!;
    const i = list.indexOf(h ^ 1);
    return list[(i - 1 + list.length) % list.length];
  };

  const visited = new Set<number>();
  const rooms: Room[] = [];
  for (let h0 = 0; h0 < edges.length * 2; h0++) {
    if (visited.has(h0)) continue;
    const loop: number[] = [];
    let h = h0;
    while (!visited.has(h)) {
      visited.add(h);
      loop.push(h);
      h = next(h);
    }
    if (h !== h0 || loop.length < 3) continue;
    const poly = loop.map((x) => pts[from(x)]);
    if (signedArea(poly) <= 1e-6) continue; // face extérieure

    const loopEdges = loop.map((x) => edges[x >> 1]);
    const walls = loopEdges.map((e) => e.wall);
    const inner = innerPolygon(poly, walls);
    let area = signedArea(inner);
    const valid = area > 1e-6;
    if (!valid) area = signedArea(poly);
    const ring = valid ? inner : poly;

    let perimeter = 0;
    let wallArea = 0;
    loop.forEach((x, i) => {
      const e = edges[x >> 1];
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      perimeter += len;
      wallArea += len * e.wall.height;
      const lo = Math.min(e.tu, e.tv);
      const hi = Math.max(e.tu, e.tv);
      for (const o of project.openings) {
        if (o.wallId === e.wall.id && o.pos >= lo && o.pos <= hi) wallArea -= o.width * o.height;
      }
    });

    const label = interiorPoint(ring);
    const style = project.labels.find((l) => pointInPoly(l.p, poly));
    rooms.push({
      id: [...new Set(walls.map((w) => w.id))].sort().join('|'),
      poly,
      inner: ring,
      area,
      perimeter,
      wallArea: Math.max(0, wallArea),
      wallIds: [...new Set(walls.map((w) => w.id))],
      sides: sidesOf(
        ring,
        walls.map((w) => w.id),
      ),
      name: style?.name ?? '',
      style,
      label,
    });
  }
  return rooms.sort((a, b) => a.label.y - b.label.y || a.label.x - b.label.x);
}

const cache = new WeakMap<Level, { version: number; rooms: Room[] }>();

/** Pièces d'un niveau, recalculées seulement quand le document a changé. */
export function roomsFor(level: Level, version: number): Room[] {
  const c = cache.get(level);
  if (c && c.version === version) return c.rooms;
  const rooms = computeRooms(level);
  cache.set(level, { version, rooms });
  return rooms;
}

/** Pièces du niveau courant. */
export const roomsOf = (store: Store): Room[] => roomsFor(store.level, store.version);

/** Modifie le nom / les finitions d'une pièce (crée l'étiquette au besoin). */
export function styleRoom(store: Store, room: Room, patch: Partial<Omit<RoomLabel, 'id' | 'p'>>): void {
  const level = store.level;
  let label = level.labels.find((l) => pointInPoly(l.p, room.poly));
  if (!label) {
    label = { id: uid(), p: { ...room.label }, name: '' };
    level.labels.push(label);
  }
  Object.assign(label, patch);
  if (patch.name !== undefined) label.name = patch.name.trim();
  if (!label.name && !label.floor && !label.wallColor) level.labels = level.labels.filter((l) => l !== label);
}

/** Pièce contenant un point (la plus petite, pour les pièces imbriquées). */
export function roomAt(rooms: Room[], p: Pt): Room | undefined {
  let best: Room | undefined;
  for (const r of rooms) if (pointInPoly(p, r.poly) && (!best || r.area < best.area)) best = r;
  return best;
}
