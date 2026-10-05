import { AutoDims, Dimension, Level, Pt, Wall, wallDir, wallExtents, wallLength, wallPolygon } from './model';
import { Room, pointInPoly } from './rooms';

/** Cotes calculées (non enregistrées) : elles suivent les murs à chaque modification. */
export interface AutoDimResult {
  dims: Dimension[];
  /** murs dont la longueur d'axe est remplacée par ces cotes (inutile de l'afficher en plus) */
  covered: Set<string>;
}

const CHAIN = 0.6; // façade → ligne de cote des ouvertures (m)
const TOTAL = 1.2; // façade → cote hors-tout (m)

const dot = (p: Pt, q: Pt) => p.x * q.x + p.y * q.y;

/** Normale côté extérieur d'un mur de façade (pièce d'un seul côté), sinon null. */
export function outsideNormal(w: Wall, rooms: Room[]): Pt | null {
  const L = wallLength(w);
  if (L < 0.05) return null;
  const d = wallDir(w);
  const n = { x: -d.y, y: d.x };
  const off = w.thickness / 2 + 0.05;
  const inRoom = (p: Pt) => rooms.some((r) => pointInPoly(p, r.poly));
  for (const f of [0.5, 0.25, 0.75]) {
    const m = { x: w.a.x + d.x * L * f, y: w.a.y + d.y * L * f };
    const plus = inRoom({ x: m.x + n.x * off, y: m.y + n.y * off });
    const minus = inRoom({ x: m.x - n.x * off, y: m.y - n.y * off });
    if (plus !== minus) return plus ? { x: -n.x, y: -n.y } : n;
  }
  return null;
}

/** Cotes intérieures : chaque face de pièce, sans répéter le côté opposé d'un rectangle. */
function interior(rooms: Room[]): Dimension[] {
  const out: Dimension[] = [];
  for (const r of rooms) {
    const xs = r.inner.map((p) => p.x);
    const ys = r.inner.map((p) => p.y);
    const ext = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const off = Math.min(0.4, Math.max(0.12, ext * 0.18));
    const done: { a: Pt; b: Pt; u: Pt; len: number }[] = [];
    r.sides.forEach((sd, i) => {
      const len = Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y);
      if (len < 0.1) return;
      const u = { x: (sd.b.x - sd.a.x) / len, y: (sd.b.y - sd.a.y) / len };
      const opposite = done.some((o) => {
        if (dot(o.u, u) > -0.999 || Math.abs(o.len - len) > 0.005) return false;
        // les deux faces se font face sur toute leur longueur
        const t = [dot(sd.a, o.u), dot(sd.b, o.u)];
        const lo = Math.max(Math.min(...t), Math.min(dot(o.a, o.u), dot(o.b, o.u)));
        const hi = Math.min(Math.max(...t), Math.max(dot(o.a, o.u), dot(o.b, o.u)));
        return hi - lo > 0.9 * len;
      });
      if (opposite) return;
      done.push({ a: sd.a, b: sd.b, u, len });
      // l'intérieur est du côté de la normale (-u.y, u.x) : décalage positif
      out.push({ id: `auto:${r.id}:${i}`, a: { ...sd.a }, b: { ...sd.b }, offset: off });
    });
  }
  return out;
}

interface Face {
  /** normale extérieure, direction de la façade (u), position de la ligne (c = no·P) */
  no: Pt;
  u: Pt;
  c: number;
  t0: number;
  t1: number;
  walls: Wall[];
}

/** Faces extérieures, fusionnées quand une façade est faite de plusieurs murs alignés. */
export function facades(level: Level, rooms: Room[]): Face[] {
  const faces: Face[] = [];
  for (const w of level.walls) {
    const no = outsideNormal(w, rooms);
    if (!no) continue;
    const d = wallDir(w);
    const [e0, e1] = wallExtents(level, w);
    const h = w.thickness / 2;
    const A = { x: w.a.x - d.x * e0 + no.x * h, y: w.a.y - d.y * e0 + no.y * h };
    const B = { x: w.b.x + d.x * e1 + no.x * h, y: w.b.y + d.y * e1 + no.y * h };
    const u = { x: no.y, y: -no.x };
    const ta = dot(A, u);
    const tb = dot(B, u);
    faces.push({ no, u, c: dot(A, no), t0: Math.min(ta, tb), t1: Math.max(ta, tb), walls: [w] });
  }
  for (let changed = true; changed; ) {
    changed = false;
    outer: for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        const f = faces[i];
        const g = faces[j];
        if (dot(f.no, g.no) < 0.9999 || Math.abs(f.c - g.c) > 0.005) continue;
        if (g.t0 > f.t1 + 0.01 || g.t1 < f.t0 - 0.01) continue;
        f.t0 = Math.min(f.t0, g.t0);
        f.t1 = Math.max(f.t1, g.t1);
        f.walls.push(...g.walls);
        faces.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
  return faces;
}

/** Cotes extérieures : chaîne des ouvertures le long de chaque façade, puis hors-tout. */
function exterior(level: Level, rooms: Room[]): Dimension[] {
  const out: Dimension[] = [];
  const faces = facades(level, rooms);
  faces.forEach((f, fi) => {
    const P = (t: number): Pt => ({ x: f.u.x * t + f.no.x * f.c, y: f.u.y * t + f.no.y * f.c });
    const ticks = [f.t0, f.t1];
    for (const w of f.walls) {
      const d = wallDir(w);
      for (const o of level.openings) {
        if (o.wallId !== w.id) continue;
        for (const s of [-1, 1]) {
          const e = { x: w.a.x + d.x * (o.pos + (s * o.width) / 2), y: w.a.y + d.y * (o.pos + (s * o.width) / 2) };
          const t = dot(e, f.u);
          if (t > f.t0 + 0.005 && t < f.t1 - 0.005) ticks.push(t);
        }
      }
    }
    ticks.sort((p, q) => p - q);
    const uniq = ticks.filter((t, i) => i === 0 || t - ticks[i - 1] > 0.005);
    for (let i = 0; i + 1 < uniq.length; i++) {
      // la normale de la cote (-u.y, u.x) est la normale extérieure : décalage positif = dehors
      out.push({ id: `auto:f${fi}:${i}`, a: P(uniq[i]), b: P(uniq[i + 1]), offset: CHAIN });
    }
  });

  if (level.walls.length >= 2) {
    const pts = level.walls.flatMap((w) => wallPolygon(level, w));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    // inutile si une façade du même côté a déjà exactement cette longueur, d'un seul tenant
    const single = (no: Pt, len: number) =>
      out.some((d) => {
        const l = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
        const n = { x: -(d.b.y - d.a.y) / l, y: (d.b.x - d.a.x) / l };
        return dot(n, no) > 0.999 && Math.abs(l - len) < 0.01;
      });
    if (maxX - minX > 0.1 && !single({ x: 0, y: -1 }, maxX - minX)) {
      out.push({ id: 'auto:top', a: { x: minX, y: minY }, b: { x: maxX, y: minY }, offset: -TOTAL });
    }
    if (maxY - minY > 0.1 && !single({ x: -1, y: 0 }, maxY - minY)) {
      out.push({ id: 'auto:left', a: { x: minX, y: minY }, b: { x: minX, y: maxY }, offset: TOTAL });
    }
  }
  return out;
}

export function autoDimensions(level: Level, rooms: Room[], mode: AutoDims): AutoDimResult {
  const dims: Dimension[] = [];
  const covered = new Set<string>();
  if (mode === 'interior' || mode === 'all') {
    dims.push(...interior(rooms));
    for (const r of rooms) r.wallIds.forEach((id) => covered.add(id));
  }
  if (mode === 'exterior' || mode === 'all') {
    dims.push(...exterior(level, rooms));
    for (const w of level.walls) if (outsideNormal(w, rooms)) covered.add(w.id);
  }
  return { dims, covered };
}

const cache = new WeakMap<Level, { version: number; mode: AutoDims; res: AutoDimResult }>();

/** Comme autoDimensions, recalculé seulement quand le document a changé. */
export function autoDimsFor(level: Level, rooms: Room[], mode: AutoDims, version: number): AutoDimResult {
  const c = cache.get(level);
  if (c && c.version === version && c.mode === mode) return c.res;
  const res = autoDimensions(level, rooms, mode);
  cache.set(level, { version, mode, res });
  return res;
}
