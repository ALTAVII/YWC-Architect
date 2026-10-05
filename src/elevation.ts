// Coupes, façades et élévations intérieures : dessins vectoriels en (s, z),
// s le long du plan de vue (vers la droite du dessin), z vers le haut, en mètres.
// Les mêmes formes servent à l'écran (elevpane.ts) et au PDF (pdf.ts).

import { DEFAULT_WALL } from './materials';
import {
  Item,
  Level,
  Opening,
  Project,
  Pt,
  SLAB,
  Section,
  Status,
  Wall,
  itemCorners,
  sortedLevels,
  statusOf,
  wallDir,
  wallLength,
  wallPolygon,
} from './model';
import { Room, computeRooms, pointInPoly } from './rooms';

export type V2 = [number, number];
/** 'cut' = poché (couleur de la phase), 'paper' = blanc, 'glass' = vitrage, 'ground' = terrain, ou une couleur '#rrggbb'. */
export type Fill = 'none' | 'paper' | 'cut' | 'glass' | 'ground' | 'ink' | `#${string}`;
export type Pen = 'thin' | 'normal' | 'thick' | 'none';

export type EShape =
  | { t: 'poly'; pts: V2[]; fill: Fill; pen?: Pen; dash?: boolean; phase?: Status }
  | { t: 'line'; pts: V2[]; pen?: Pen; dash?: boolean; phase?: Status }
  | { t: 'circle'; c: V2; r: number; fill: Fill; pen?: Pen; dash?: boolean; phase?: Status }
  /** size en points typographiques */
  | { t: 'text'; at: V2; s: string; size: number; align?: 'left' | 'center' | 'right'; bold?: boolean }
  /** cote : ligne décalée de `off` mètres le long de la normale (-uz, us) de a → b */
  | { t: 'dim'; a: V2; b: V2; off: number }
  /** repère de niveau (altitude) */
  | { t: 'level'; at: V2; label: string; sub?: string };

export interface ElevBox {
  s0: number;
  s1: number;
  z0: number;
  z1: number;
}

export interface ElevDrawing {
  key: string;
  title: string;
  shapes: EShape[];
  box: ElevBox;
  /** mur ou façade à souligner sur le plan (v = sens du regard) */
  focus?: { levelId?: string; a: Pt; b: Pt; v: Pt };
}

export type ElevTarget =
  | { kind: 'wall'; levelId: string; anchor: Pt; wallId: string; side: number }
  | { kind: 'facade'; dir: number }
  | { kind: 'section'; id: string };

export interface ElevEntry {
  key: string;
  label: string;
  /** libellé du groupe dans la liste */
  group: string;
  target: ElevTarget;
  /** élévation intérieure : indices de la pièce et de la face */
  room?: number;
  side?: number;
}

// ---------- géométrie ----------

/** Plan de vue : origine, direction du dessin (u) et sens du regard (v), avec u = (-v.y, v.x). */
interface Frame {
  o: Pt;
  u: Pt;
  v: Pt;
}

const S = (f: Frame, p: Pt) => (p.x - f.o.x) * f.u.x + (p.y - f.o.y) * f.u.y;
const D = (f: Frame, p: Pt) => (p.x - f.o.x) * f.v.x + (p.y - f.o.y) * f.v.y;
const planPt = (f: Frame, s: number, d: number): Pt => ({
  x: f.o.x + f.u.x * s + f.v.x * d,
  y: f.o.y + f.u.y * s + f.v.y * d,
});
const min = (a: number[]) => Math.min(...a);
const max = (a: number[]) => Math.max(...a);
const unit = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};

/** Partie d'un polygone devant l'observateur (profondeur ≥ 0). */
function clipFront(f: Frame, poly: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dp = D(f, p);
    const dq = D(f, q);
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

/** Intervalles (en s) où le plan de coupe (profondeur 0) traverse un polygone. */
function cutIntervals(f: Frame, poly: Pt[]): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dp = D(f, p);
    const dq = D(f, q);
    if (dp < 0 !== dq < 0) xs.push(S(f, p) + (S(f, q) - S(f, p)) * (dp / (dp - dq)));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-4) out.push([xs[i], xs[i + 1]]);
  return out;
}

function subtract(iv: [number, number][], holes: [number, number][]): [number, number][] {
  let out = iv;
  for (const [h0, h1] of holes) {
    out = out.flatMap(([a, b]): [number, number][] => {
      if (h1 <= a || h0 >= b) return [[a, b]];
      const r: [number, number][] = [];
      if (h0 > a) r.push([a, h0]);
      if (h1 < b) r.push([h1, b]);
      return r;
    });
  }
  return out;
}

/** Orientation (nord, sud-est…) d'une direction du plan, selon le nord du projet. */
export function compass(v: Pt, north: number): string {
  const r = (north * Math.PI) / 180;
  const N = { x: Math.sin(r), y: -Math.cos(r) };
  const E = { x: -N.y, y: N.x };
  const az = (Math.atan2(v.x * E.x + v.y * E.y, v.x * N.x + v.y * N.y) * 180) / Math.PI;
  const names = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  return names[Math.round((((az % 360) + 360) % 360) / 45) % 8];
}

const fmt = (n: number) => n.toFixed(2).replace('.', ',');
export const altitude = (z: number) => (Math.abs(z) < 0.005 ? '±0,00' : `${z > 0 ? '+' : '-'}${fmt(Math.abs(z))}`);

// ---------- formes ----------

type Poly = Extract<EShape, { t: 'poly' }>;

const R = (s0: number, z0: number, s1: number, z1: number, fill: Fill = 'paper', pen: Pen = 'normal'): Poly => ({
  t: 'poly',
  pts: [
    [s0, z0],
    [s1, z0],
    [s1, z1],
    [s0, z1],
  ],
  fill,
  pen,
});

const Ln = (pen: Pen, ...c: number[]): EShape => {
  const pts: V2[] = [];
  for (let i = 0; i + 1 < c.length; i += 2) pts.push([c[i], c[i + 1]]);
  return { t: 'line', pts, pen };
};

const Ci = (s: number, z: number, r: number, fill: Fill = 'none', pen: Pen = 'thin'): EShape => ({
  t: 'circle',
  c: [s, z],
  r,
  fill,
  pen,
});

const Tx = (s: number, z: number, str: string, size = 6): EShape => ({
  t: 'text',
  at: [s, z],
  s: str,
  size,
  align: 'center',
});

/** Déplace / étire horizontalement des formes et leur applique un style. */
function place(shapes: EShape[], ds: number, dz: number, kx = 1): EShape[] {
  const P = ([x, z]: V2): V2 => [ds + x * kx, dz + z];
  return shapes.map((sh): EShape => {
    if (sh.t === 'poly' || sh.t === 'line') return { ...sh, pts: sh.pts.map(P) };
    if (sh.t === 'circle') return { ...sh, c: P(sh.c) };
    if (sh.t === 'text') return { ...sh, at: P(sh.at) };
    return sh;
  });
}

const styled = (shapes: EShape[], style: { phase?: Status; dash?: boolean; pen?: Pen }): EShape[] =>
  shapes.map((sh) => (sh.t === 'poly' || sh.t === 'line' || sh.t === 'circle' ? { ...sh, ...style } : sh));

/** Garde la partie des formes comprise entre s = lo et s = hi (coupes : longueur du trait de coupe). */
function clipShapes(shapes: EShape[], lo: number, hi: number): EShape[] {
  const half = (pts: V2[], bound: number, sgn: number): V2[] => {
    const out: V2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const dp = sgn * (p[0] - bound);
      const dq = sgn * (q[0] - bound);
      if (dp >= 0) out.push(p);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    return out;
  };
  const seg = (p: V2, q: V2): [V2, V2] | null => {
    let t0 = 0;
    let t1 = 1;
    const ds = q[0] - p[0];
    for (const [bound, sgn] of [
      [lo, 1],
      [hi, -1],
    ]) {
      const a = sgn * (p[0] - bound);
      const b = sgn * ds;
      if (Math.abs(b) < 1e-12) {
        if (a < 0) return null;
      } else if (b > 0) t0 = Math.max(t0, -a / b);
      else t1 = Math.min(t1, -a / b);
    }
    if (t0 > t1) return null;
    const at = (t: number): V2 => [p[0] + ds * t, p[1] + (q[1] - p[1]) * t];
    return [at(t0), at(t1)];
  };
  const out: EShape[] = [];
  for (const sh of shapes) {
    if (sh.t === 'poly') {
      const pts = half(half(sh.pts, lo, 1), hi, -1);
      if (pts.length >= 3) out.push({ ...sh, pts });
    } else if (sh.t === 'line') {
      let cur: V2[] = [];
      const flush = () => {
        if (cur.length > 1) out.push({ ...sh, pts: cur });
        cur = [];
      };
      for (let i = 0; i + 1 < sh.pts.length; i++) {
        const c = seg(sh.pts[i], sh.pts[i + 1]);
        if (!c) {
          flush();
          continue;
        }
        const last = cur[cur.length - 1];
        if (last && (Math.abs(last[0] - c[0][0]) > 1e-9 || Math.abs(last[1] - c[0][1]) > 1e-9)) flush();
        if (!cur.length) cur.push(c[0]);
        cur.push(c[1]);
      }
      flush();
    } else if (sh.t === 'circle' || sh.t === 'text') {
      const s = sh.t === 'circle' ? sh.c[0] : sh.at[0];
      if (s >= lo - 1e-9 && s <= hi + 1e-9) out.push(sh);
    } else out.push(sh);
  }
  return out;
}

/** Étendue d'un dessin, cotes et repères compris. */
function boxOf(shapes: EShape[]): ElevBox {
  let s0 = Infinity;
  let s1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const add = (s: number, z: number) => {
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  };
  for (const sh of shapes) {
    if (sh.t === 'poly' || sh.t === 'line') sh.pts.forEach(([s, z]) => add(s, z));
    else if (sh.t === 'circle') {
      add(sh.c[0] - sh.r, sh.c[1] - sh.r);
      add(sh.c[0] + sh.r, sh.c[1] + sh.r);
    } else if (sh.t === 'text') add(sh.at[0], sh.at[1]);
    else if (sh.t === 'dim') {
      const l = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]) || 1;
      const n: V2 = [-(sh.b[1] - sh.a[1]) / l, (sh.b[0] - sh.a[0]) / l];
      const k = sh.off + (sh.off >= 0 ? 0.12 : -0.12);
      for (const p of [sh.a, sh.b]) {
        add(p[0], p[1]);
        add(p[0] + n[0] * k, p[1] + n[1] * k);
      }
    } else if (sh.t === 'level') {
      add(sh.at[0], sh.at[1]);
      add(sh.at[0] + 0.9, sh.at[1] + 0.3);
    }
  }
  if (!isFinite(s0)) return { s0: 0, s1: 1, z0: 0, z1: 1 };
  return { s0, s1, z0, z1 };
}

/** Chaîne de cotes entre des abscisses (horizontale) ou des hauteurs (verticale). */
function chain(ticks: number[], other: number, off: number, vertical: boolean): EShape[] {
  const sorted = [...ticks].sort((a, b) => a - b).filter((t, i, arr) => i === 0 || t - arr[i - 1] > 0.005);
  const out: EShape[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    out.push(
      vertical
        ? { t: 'dim', a: [other, sorted[i]], b: [other, sorted[i + 1]], off }
        : { t: 'dim', a: [sorted[i], other], b: [sorted[i + 1], other], off },
    );
  }
  return out;
}

// ---------- vues de face des objets ----------

/** Équipements ponctuels : leur hauteur est notée à côté (utile pour l'électricien, le plombier). */
export const POINT_TYPES = new Set([
  'outlet',
  'outlet-32a',
  'switch',
  'rj45',
  'water-inlet',
  'gas-inlet',
  'water-meter',
  'drain',
  'light',
  'wall-light',
  'spot',
  'smoke-detector',
  'thermostat',
  'vmc',
]);

/** Vue de face d'un objet : x de -w/2 à w/2 (gauche → droite vu de face), z de 0 à h. */
function elevFront(type: string, w: number, h: number): EShape[] {
  const hw = w / 2;
  const box = R(-hw, 0, hw, h);
  const cabinet = (doors: number): EShape[] => {
    const plinth = 0.1;
    const top = 0.04;
    const out: EShape[] = [box, Ln('thin', -hw, plinth, hw, plinth), R(-hw, h - top, hw, h)];
    for (let i = 1; i < doors; i++) {
      const x = -hw + (w * i) / doors;
      out.push(Ln('thin', x, plinth, x, h - top));
    }
    for (let i = 0; i < doors; i++) {
      const xc = -hw + (w * (i + 0.5)) / doors;
      out.push(Ln('normal', xc - 0.05, h - top - 0.07, xc + 0.05, h - top - 0.07));
    }
    return out;
  };
  const plate = (inner: EShape[]): EShape[] => {
    const a = Math.max(0.035, Math.min(0.05, h / 2));
    return [R(-a, h / 2 - a, a, h / 2 + a), ...inner.map((s) => s)];
  };
  switch (type) {
    case 'base-cabinet':
    case 'island':
      return cabinet(w > 0.7 ? 2 : 1);
    case 'sink-double':
    case 'kitchen-sink': {
      const xc = -Math.min(0.45, w * 0.4) / 2 - 0.05;
      return [...cabinet(2), Ln('normal', xc, h, xc, h + 0.28, xc + 0.13, h + 0.28, xc + 0.13, h + 0.22)];
    }
    case 'cooker':
    case 'cooktop':
      return [
        box,
        Ln('thin', -hw, 0.1, hw, 0.1),
        R(-hw, h - 0.04, hw, h),
        R(-hw + 0.03, 0.14, hw - 0.03, h - 0.08, 'none', 'thin'),
        R(-hw + 0.08, 0.22, hw - 0.08, h - 0.3, 'glass', 'thin'),
        Ln('normal', -hw + 0.08, h - 0.15, hw - 0.08, h - 0.15),
        R(-hw + 0.04, h, hw - 0.04, h + 0.015, 'ink', 'thin'),
      ];
    case 'dishwasher':
      return [box, Ln('thin', -hw, 0.1, hw, 0.1), Ln('thin', -hw, h - 0.1, hw, h - 0.1), Tx(0, h / 2, 'LV')];
    case 'dryer':
    case 'washing-machine':
      return [
        box,
        Ln('thin', -hw, h - 0.12, hw, h - 0.12),
        Ci(0, (h - 0.12) / 2, Math.min(w, h) * 0.27, 'glass', 'normal'),
      ];
    case 'american-fridge':
    case 'freezer':
    case 'fridge': {
      const m = h * 0.62;
      return [
        box,
        Ln('thin', -hw, m, hw, m),
        Ln('normal', hw - 0.06, m + 0.1, hw - 0.06, m + 0.35),
        Ln('normal', hw - 0.06, m - 0.1, hw - 0.06, m - 0.35),
        Tx(0, m / 2, 'RF'),
      ];
    }
    case 'wall-cabinet':
      return [box, R(-hw + 0.015, 0.015, hw - 0.015, h - 0.015, 'none', 'thin'), Ln('normal', -0.05, 0.06, 0.05, 0.06)];
    case 'bidet':
    case 'wc': {
      const t = Math.min(0.18, hw * 0.9);
      const b = Math.min(0.19, hw);
      return [
        R(-t, 0.44, t, Math.max(h, 0.6)),
        {
          t: 'poly',
          pts: [
            [-b, 0.4],
            [b, 0.4],
            [b * 0.62, 0],
            [-b * 0.62, 0],
          ],
          fill: 'paper',
          pen: 'normal',
        },
        R(-b - 0.01, 0.4, b + 0.01, 0.44),
      ];
    }
    case 'washbasin':
      return [
        R(-0.07, 0, 0.07, h - 0.16),
        {
          t: 'poly',
          pts: [
            [-hw, h],
            [hw, h],
            [hw * 0.8, h - 0.16],
            [-hw * 0.8, h - 0.16],
          ],
          fill: 'paper',
          pen: 'normal',
        },
        Ln('normal', 0, h, 0, h + 0.12, 0.08, h + 0.12),
      ];
    case 'double-vanity':
    case 'vanity':
      return [
        R(-hw, 0.1, hw, h - 0.03),
        Ln('thin', 0, 0.1, 0, h - 0.03),
        R(-hw, h - 0.03, hw, h),
        Ln('normal', 0, h, 0, h + 0.15, 0.08, h + 0.15),
      ];
    case 'walk-in-shower':
    case 'shower':
      return [
        R(-hw, 0, hw, 0.06),
        R(-hw, 0.06, hw, h, 'none', 'thin'),
        Ln('normal', hw - 0.1, 1.0, hw - 0.1, h - 0.12),
        Ci(hw - 0.1, h - 0.08, 0.05, 'paper', 'normal'),
      ];
    case 'bathtub':
      return [
        box,
        Ln('thin', -hw, h - 0.05, hw, h - 0.05),
        Ln('normal', hw - 0.15, h, hw - 0.15, h + 0.15, hw - 0.27, h + 0.15),
      ];
    case 'towel-radiator':
    case 'radiator': {
      const out: EShape[] = [box];
      const n = Math.max(3, Math.round(w / 0.08));
      for (let i = 1; i < n; i++) {
        const x = -hw + (w * i) / n;
        out.push(Ln('thin', x, 0.03, x, h - 0.03));
      }
      return out;
    }
    case 'water-heater':
      return [box, Ln('thin', -hw, 0.1, hw, 0.1), Ln('thin', -hw, h - 0.1, hw, h - 0.1), Tx(0, h / 2, 'CE')];
    case 'outlet-32a':
    case 'outlet':
      return plate([Ci(0, h / 2, 0.022)]);
    case 'switch':
      return plate([R(-0.012, h / 2 - 0.022, 0.012, h / 2 + 0.022, 'none', 'thin')]);
    case 'rj45':
      return plate([R(-0.018, h / 2 - 0.012, 0.018, h / 2 + 0.014, 'none', 'thin')]);
    case 'gas-inlet':
    case 'water-meter':
    case 'water-inlet': {
      const r = Math.max(0.03, Math.min(hw, h / 2) * 0.8);
      return [Ci(0, h / 2, r, 'paper', 'normal'), Ln('thin', -r * 0.6, h / 2, r * 0.6, h / 2)];
    }
    case 'drain':
      return [Ci(0, h / 2, Math.max(0.03, Math.min(hw, h / 2) * 0.8), 'ink', 'normal')];
    case 'wall-light':
    case 'light':
      return [
        {
          t: 'poly',
          pts: [
            [-0.15, 0],
            [0.15, 0],
            [0.06, h * 0.7],
            [-0.06, h * 0.7],
          ],
          fill: 'paper',
          pen: 'normal',
        },
        Ln('normal', 0, h * 0.7, 0, h),
      ];
    case 'spot':
    case 'smoke-detector':
    case 'vmc':
      return [box, Ln('thin', -hw * 0.6, h / 2, hw * 0.6, h / 2)];
    case 'panel': {
      const out: EShape[] = [box];
      for (let i = 1; i < 4; i++) out.push(Ln('thin', -hw + 0.04, (h * i) / 4, hw - 0.04, (h * i) / 4));
      return out;
    }
    case 'sofa':
    case 'sofa-2':
    case 'armchair': {
      const arm = Math.min(0.18, w * 0.15);
      return [
        R(-hw + arm, 0.4, hw - arm, h),
        R(-hw, 0.1, hw, 0.42),
        R(-hw, 0.1, -hw + arm, 0.62),
        R(hw - arm, 0.1, hw, 0.62),
        Ln('normal', -hw + 0.05, 0.1, -hw + 0.05, 0),
        Ln('normal', hw - 0.05, 0.1, hw - 0.05, 0),
      ];
    }
    case 'chair':
      return [
        R(-hw + 0.03, 0.47, hw - 0.03, h, 'none', 'normal'),
        R(-hw, 0.42, hw, 0.47),
        Ln('normal', -hw + 0.03, 0, -hw + 0.03, 0.42),
        Ln('normal', hw - 0.03, 0, hw - 0.03, 0.42),
      ];
    case 'table':
    case 'dining-table':
    case 'console':
    case 'coffee-table':
    case 'desk': {
      const out: EShape[] = [
        R(-hw, h - 0.04, hw, h),
        R(-hw + 0.03, 0, -hw + 0.08, h - 0.04),
        R(hw - 0.08, 0, hw - 0.03, h - 0.04),
      ];
      if (type === 'desk' && w > 0.9)
        out.push(R(hw - 0.48, h - 0.2, hw - 0.08, h - 0.04), Ln('normal', hw - 0.32, h - 0.12, hw - 0.24, h - 0.12));
      return out;
    }
    case 'round-table':
      return [R(-hw, h - 0.04, hw, h), R(-0.04, 0.03, 0.04, h - 0.04), R(-0.25, 0, 0.25, 0.03)];
    case 'bed-double':
    case 'bed-single':
      return [
        R(-hw, 0.08, hw, 0.32),
        R(-hw + 0.02, 0.32, hw - 0.02, h),
        Ln('normal', -hw + 0.05, 0.08, -hw + 0.05, 0),
        Ln('normal', hw - 0.05, 0.08, hw - 0.05, 0),
      ];
    case 'wardrobe':
      return [
        box,
        Ln('thin', -hw, 0.08, hw, 0.08),
        Ln('thin', 0, 0.08, 0, h),
        Ln('normal', -0.04, h / 2 - 0.15, -0.04, h / 2 + 0.15),
        Ln('normal', 0.04, h / 2 - 0.15, 0.04, h / 2 + 0.15),
      ];
    case 'bookshelf': {
      const out: EShape[] = [box];
      const n = Math.max(2, Math.round(h / 0.38));
      for (let i = 1; i < n; i++) out.push(Ln('thin', -hw + 0.02, (h * i) / n, hw - 0.02, (h * i) / n));
      return out;
    }
    case 'dresser':
    case 'nightstand':
    case 'tv-unit': {
      const n = type === 'nightstand' ? 2 : 3;
      const out: EShape[] = [box];
      for (let i = 1; i < n; i++) out.push(Ln('thin', -hw, (h * i) / n, hw, (h * i) / n));
      for (let i = 0; i < n; i++) out.push(Ln('normal', -0.06, (h * (i + 0.5)) / n, 0.06, (h * (i + 0.5)) / n));
      return out;
    }
    default:
      return [box];
  }
}

/** Escalier : profil des marches vu de côté, sinon nez de marches vus de face. */
function stairShapes(it: Item, f: Frame, z0: number, cut: boolean): EShape[] {
  const r = (it.rot * Math.PI) / 180;
  const up = { x: Math.sin(r), y: -Math.cos(r) }; // sens de la montée (vers le dos de l'objet)
  const run = up.x * f.u.x + up.y * f.u.y;
  const n = Math.max(2, Math.round(it.h / 0.18));
  const rise = it.h / n;
  if (Math.abs(run) > 0.7) {
    const sf = S(f, { x: it.x, y: it.y }) - (run * it.d) / 2;
    const step = (run * it.d) / n;
    const pts: V2[] = [[sf, z0]];
    for (let k = 0; k < n; k++)
      pts.push([sf + step * k, z0 + rise * (k + 1)], [sf + step * (k + 1), z0 + rise * (k + 1)]);
    pts.push([sf + step * n, z0 + it.h - Math.min(0.2, it.h / 3)], [sf + step, z0]);
    return [{ t: 'poly', pts, fill: cut ? 'cut' : 'paper', pen: cut ? 'normal' : 'thin' }];
  }
  const ss = itemCorners(it).map((p) => S(f, p));
  const out: EShape[] = [R(min(ss), z0, max(ss), z0 + it.h, 'paper', 'thin')];
  for (let k = 1; k < n; k++) out.push(Ln('thin', min(ss), z0 + rise * k, max(ss), z0 + rise * k));
  return out;
}

/** Un objet vu dans le plan de vue : vue de face s'il regarde l'observateur, sinon son encombrement. */
function itemShapes(it: Item, f: Frame, Z: number, final: boolean, cut: boolean): EShape[] {
  const ss = itemCorners(it).map((p) => S(f, p));
  const s0 = min(ss);
  const s1 = max(ss);
  const z0 = Z + it.elev;
  let shapes: EShape[];
  if (it.type === 'stairs') shapes = stairShapes(it, f, z0, cut);
  else {
    const r = (it.rot * Math.PI) / 180;
    // face avant de l'objet (+y local) tournée vers l'observateur (-v) ?
    const facing = Math.sin(r) * f.v.x - Math.cos(r) * f.v.y;
    shapes =
      facing > 0.9
        ? place(elevFront(it.type, it.w, it.h), (s0 + s1) / 2, z0, (s1 - s0) / it.w)
        : [R(s0, z0, s1, z0 + it.h)];
    // meuble traversé par le plan de coupe : contour épais
    if (cut) shapes = [R(s0, z0, s1, z0 + it.h, 'paper', 'thick'), ...shapes];
  }
  const st = statusOf(it);
  return final ? shapes : styled(shapes, { phase: st, ...(st === 'demolish' ? { dash: true } : {}) });
}

/** Porte ou fenêtre vue de face entre s0 et s1 ; hinge = côté des paumelles et sens d'ouverture (portes). */
function openingShapes(
  kind: Opening['kind'],
  s0: number,
  s1: number,
  z0: number,
  z1: number,
  hinge?: { atS0: boolean; toward: boolean },
): EShape[] {
  const f = Math.min(0.05, (s1 - s0) / 6, (z1 - z0) / 6);
  if (kind === 'window') {
    const out: EShape[] = [R(s0, z0, s1, z1), R(s0 + f, z0 + f, s1 - f, z1 - f, 'glass', 'thin')];
    if (s1 - s0 > 0.9) out.push(Ln('thin', (s0 + s1) / 2, z0 + f, (s0 + s1) / 2, z1 - f));
    out.push(Ln('normal', s0 - 0.03, z0, s1 + 0.03, z0));
    return out;
  }
  const out: EShape[] = [R(s0, z0, s1, z1), R(s0 + f, z0, s1 - f, z1 - f, 'none', 'thin')];
  if (hinge) {
    // triangle d'ouverture : la pointe est du côté des paumelles ; pointillés si le battant s'ouvre de l'autre côté
    const hs = hinge.atS0 ? s0 + f : s1 - f;
    const os = hinge.atS0 ? s1 - f : s0 + f;
    out.push({
      t: 'line',
      pts: [
        [os, z0],
        [hs, (z0 + z1 - f) / 2],
        [os, z1 - f],
      ],
      pen: 'thin',
      dash: !hinge.toward,
    });
    const k = hinge.atS0 ? -1 : 1;
    out.push(Ln('normal', os + k * 0.05, z0 + 1.0, os + k * 0.13, z0 + 1.0));
  }
  return out;
}

/** Ouverture d'un mur vue dans le plan de vue (null si vue par la tranche). */
function openingIn(o: Opening, w: Wall, f: Frame, Z: number, lo = -Infinity, hi = Infinity): EShape[] {
  const d = wallDir(w);
  const hinge = { x: w.a.x + d.x * (o.pos - o.width / 2), y: w.a.y + d.y * (o.pos - o.width / 2) };
  const other = { x: w.a.x + d.x * (o.pos + o.width / 2), y: w.a.y + d.y * (o.pos + o.width / 2) };
  const hs = S(f, hinge);
  let s0 = Math.min(hs, S(f, other));
  let s1 = Math.max(hs, S(f, other));
  s0 = Math.max(s0, lo);
  s1 = Math.min(s1, hi);
  if (s1 - s0 < 0.03) return [];
  // le battant s'ouvre du côté de la normale du mur (comme sur le plan)
  const toward = -d.y * f.v.x + d.x * f.v.y < 0;
  const h = o.kind === 'door' ? { atS0: Math.abs(hs - s0) < Math.abs(hs - s1), toward } : undefined;
  return openingShapes(o.kind, s0, s1, Z + o.sill, Z + o.sill + o.height, h);
}

const BEYOND: Record<Status, Fill> = { existing: 'paper', demolish: '#fdf3cf', new: '#fbe3e1' };

interface Group {
  /** profondeur du point le plus proche, et profondeur moyenne (départage les murs vus par la tranche) */
  depth: number;
  mean?: number;
  shapes: EShape[];
}

/** Du plus loin au plus proche (algorithme du peintre). */
const farFirst = (a: Group, b: Group) =>
  Math.abs(a.depth - b.depth) > 0.01 ? b.depth - a.depth : (b.mean ?? b.depth) - (a.mean ?? a.depth);

/** Mur vu au-delà du plan de coupe (ou en façade), avec ses ouvertures. */
function wallBeyond(level: Level, w: Wall, f: Frame, Z: number, final: boolean, clip: boolean): Group | null {
  if (wallLength(w) < 1e-3) return null;
  const poly = wallPolygon(level, w);
  const fr = clip ? clipFront(f, poly) : poly;
  if (fr.length < 3) return null;
  const ss = fr.map((p) => S(f, p));
  const s0 = min(ss);
  const s1 = max(ss);
  if (s1 - s0 < 1e-3) return null;
  const st = final ? 'existing' : statusOf(w);
  const shapes: EShape[] = [
    { ...R(s0, Z, s1, Z + w.height, BEYOND[st], 'thin'), ...(st === 'demolish' ? { dash: true } : {}) },
  ];
  for (const o of level.openings) {
    if (o.wallId === w.id) shapes.push(...styled(openingIn(o, w, f, Z, s0, s1), { pen: 'thin' }));
  }
  const ds = fr.map((p) => D(f, p));
  return { depth: min(ds), mean: ds.reduce((a, b) => a + b, 0) / ds.length, shapes };
}

/** Mur traversé par le plan de coupe : poché, interrompu par l'ouverture coupée. */
function wallCut(level: Level, w: Wall, f: Frame, Z: number, [s0, s1]: [number, number], phase: Status): EShape[] {
  const da = D(f, w.a);
  const db = D(f, w.b);
  const along = Math.abs(da - db) > 1e-9 ? (da / (da - db)) * wallLength(w) : null;
  const o =
    along === null ? undefined : level.openings.find((x) => x.wallId === w.id && Math.abs(along - x.pos) < x.width / 2);
  const H = w.height;
  const cut = (z0: number, z1: number): EShape => ({ ...R(s0, Z + z0, s1, Z + z1, 'cut', 'normal'), phase });
  if (!o) return [cut(0, H)];
  const out: EShape[] = [];
  const top = Math.min(H, o.sill + o.height);
  if (o.sill > 0.001) out.push(cut(0, o.sill));
  if (top < H - 0.001) out.push(cut(top, H));
  if (o.kind === 'window') {
    const m = (s0 + s1) / 2;
    out.push(R(m - 0.025, Z + o.sill, m + 0.025, Z + top, 'glass', 'thin'));
  }
  return out;
}

const levelFor = (lv: Level, final: boolean): Level =>
  final ? { ...lv, walls: lv.walls.filter((w) => statusOf(w) !== 'demolish') } : lv;

/** Repères d'altitude et cotes de hauteur des niveaux. */
function levelAnnotations(levels: Level[], sLeft: number, sRight: number): EShape[] {
  const out: EShape[] = [];
  const ticks: number[] = [];
  for (const lv of levels) {
    out.push({ t: 'level', at: [sRight + 0.35, lv.elevation], label: altitude(lv.elevation), sub: lv.name });
    ticks.push(lv.elevation, lv.elevation + lv.height);
  }
  out.push(...chain(ticks, sLeft, 0.45, true));
  return out;
}

// ---------- vues ----------

/** Élévation intérieure d'une face de pièce : mur vu de l'intérieur avec ouvertures, meubles et équipements. */
export function wallElevation(doc: Project, level: Level, rooms: Room[], ri: number, si: number): ElevDrawing | null {
  const room = rooms[ri];
  const side = room?.sides[si];
  if (!side) return null;
  const final = doc.settings.render === 'final';
  const len = Math.hypot(side.b.x - side.a.x, side.b.y - side.a.y);
  const u = unit(side.a, side.b);
  const v = { x: u.y, y: -u.x }; // vers le mur, depuis la pièce
  const f: Frame = { o: side.a, u, v };
  const q = (p: Pt) => -D(f, p); // distance au mur, côté pièce
  const byId = (id?: string) => level.walls.find((w) => w.id === id);
  const walls = side.wallIds.map(byId).filter(Boolean) as Wall[];
  const H = Math.max(0, ...walls.map((w) => w.height)) || level.height;
  const n = room.sides.length;
  const prev = byId(room.sides[(si - 1 + n) % n].wallIds.at(-1));
  const next = byId(room.sides[(si + 1) % n].wallIds[0]);
  const tl = prev?.thickness ?? 0.2;
  const tr = next?.thickness ?? 0.2;
  const slab = 0.12;
  const paint = (room.style?.wallColor ?? DEFAULT_WALL) as Fill;

  const shapes: EShape[] = [];
  const ticksS = [0, len];
  const ticksZ = [0, H];
  // faces de mur et ouvertures
  for (const w of walls) {
    const ss = wallPolygon(level, w).map((p) => S(f, p));
    const s0 = Math.max(0, min(ss));
    const s1 = Math.min(len, max(ss));
    if (s1 - s0 < 1e-3) continue;
    const demo = !final && statusOf(w) === 'demolish';
    shapes.push({ ...R(s0, 0, s1, w.height, demo ? '#fdf3cf' : paint, 'normal'), ...(demo ? { dash: true } : {}) });
    for (const o of level.openings) {
      if (o.wallId !== w.id) continue;
      const os = openingIn(o, w, f, 0, 0, len);
      if (!os.length) continue;
      shapes.push(...os);
      const xs = (os[0] as Poly).pts.map((p) => p[0]);
      ticksS.push(min(xs), max(xs));
      ticksZ.push(o.sill, Math.min(H, o.sill + o.height));
    }
  }
  // meubles et équipements posés contre cette face
  const found: { q: number; point: boolean; shapes: EShape[] }[] = [];
  const points: { s: number; z: number; it: Item }[] = [];
  for (const it of level.items) {
    if (final && statusOf(it) === 'demolish') continue;
    const cs = itemCorners(it);
    const qs = cs.map(q);
    if (min(qs) > 0.15 || max(qs) <= 0.005) continue;
    const ss = cs.map((p) => S(f, p));
    if (max(ss) < 0.01 || min(ss) > len - 0.01) continue;
    if (!pointInPoly({ x: it.x, y: it.y }, room.poly)) continue;
    const point = POINT_TYPES.has(it.type);
    found.push({ q: max(qs), point, shapes: clipShapes(itemShapes(it, f, 0, final, false), 0, len) });
    if (point) points.push({ s: (min(ss) + max(ss)) / 2, z: it.elev + it.h / 2, it });
    else {
      ticksS.push(Math.max(0, min(ss)), Math.min(len, max(ss)));
      if (it.elev > 0.005) ticksZ.push(it.elev);
      if (it.elev + it.h < H) ticksZ.push(it.elev + it.h);
    }
  }
  // du plus proche du mur au plus avancé ; les prises et arrivées restent visibles par-dessus
  found.sort((a, b) => (a.point === b.point ? a.q - b.q : a.point ? 1 : -1));
  for (const g of found) shapes.push(...g.shapes);
  for (const p of points)
    shapes.push({ t: 'text', at: [p.s + 0.07, p.z], s: `h=${fmt(p.it.elev)}`, size: 6, align: 'left' });

  // murs de retour coupés, sol et plafond
  const ph = (w?: Wall): Status | undefined => (w && !final ? statusOf(w) : undefined);
  shapes.push(
    { ...R(-tl, 0, 0, prev?.height ?? H, 'cut', 'normal'), phase: ph(prev) },
    { ...R(len, 0, len + tr, next?.height ?? H, 'cut', 'normal'), phase: ph(next) },
    R(-tl, -slab, len + tr, 0, 'cut', 'normal'),
    R(-tl, H, len + tr, H + slab, 'cut', 'normal'),
  );

  // cotes : positions et longueur en bas, hauteurs à droite, axes des équipements en haut
  const detail = ticksS.filter((t, i, a) => a.findIndex((x) => Math.abs(x - t) < 0.005) === i).length > 2;
  if (detail) shapes.push(...chain(ticksS, -slab, -0.3, false));
  shapes.push(...chain([0, len], -slab, detail ? -0.65 : -0.3, false));
  shapes.push(
    ...chain(
      ticksZ.filter((z) => z >= -0.001 && z <= H + 0.001),
      len + tr,
      -0.4,
      true,
    ),
  );
  if (points.length)
    shapes.push(...chain([0, len, ...points.map((p) => Math.min(len, Math.max(0, p.s)))], H + slab, 0.3, false));

  const name = room.name || `Pièce ${ri + 1}`;
  return {
    key: `wall:${level.id}:${ri}:${si}`,
    title: `${name} — mur ${compass(v, doc.settings.north)} (${fmt(len)} m)`,
    shapes,
    box: boxOf(shapes),
    focus: { levelId: level.id, a: side.a, b: side.b, v },
  };
}

/** Coupe verticale le long d'une ligne tracée sur le plan, tous niveaux. */
export function sectionDrawing(doc: Project, sec: Section, roomsOf: (l: Level) => Room[]): ElevDrawing {
  const L = Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y);
  const u = unit(sec.a, sec.b);
  const f: Frame = { o: sec.a, u, v: { x: u.y, y: -u.x } };
  const final = doc.settings.render === 'final';
  const levels = sortedLevels(doc);
  const groups: Group[] = [];
  const cut: EShape[] = [];
  const cutWalls: number[] = [];
  levels.forEach((lv0, li) => {
    const Z = lv0.elevation;
    const lv = levelFor(lv0, final);
    const rooms = final ? computeRooms(lv) : roomsOf(lv0);
    // planchers (sauf le plus bas), percés par les trémies d'escalier
    if (li > 0) {
      const holes = levels[li - 1].items
        .filter((i) => i.type === 'stairs')
        .flatMap((i) => cutIntervals(f, itemCorners(i)));
      for (const r of rooms) {
        for (const [s0, s1] of subtract(cutIntervals(f, r.poly), holes))
          cut.push(R(s0, Z - SLAB, s1, Z, 'cut', 'normal'));
        const fr = clipFront(f, r.poly);
        if (fr.length >= 3) {
          const ss = fr.map((p) => S(f, p));
          groups.push({
            depth: min(fr.map((p) => D(f, p))),
            shapes: [R(min(ss), Z - SLAB, max(ss), Z, 'paper', 'thin')],
          });
        }
      }
    }
    for (const w of lv.walls) {
      const g = wallBeyond(lv, w, f, Z, final, true);
      if (g) groups.push(g);
      const iv = cutIntervals(f, wallPolygon(lv, w));
      if (iv.length) {
        cut.push(...wallCut(lv, w, f, Z, iv[0], final ? 'existing' : statusOf(w)));
        if (li === 0) cutWalls.push(iv[0][0], iv[0][1]);
      }
    }
    for (const it of lv.items) {
      if (final && statusOf(it) === 'demolish') continue;
      const ds = itemCorners(it).map((p) => D(f, p));
      if (max(ds) <= 0) continue;
      const isCut = min(ds) < 0;
      const shapes = itemShapes(it, f, Z, final, isCut);
      if (isCut && it.type === 'stairs') cut.push(...shapes);
      else groups.push({ depth: Math.max(0, min(ds)), shapes });
    }
  });
  groups.sort(farFirst);
  const Z0 = levels[0].elevation;
  const geometry = clipShapes(
    [R(-1, Z0 - 0.3, L + 1, Z0, 'ground', 'none'), ...groups.flatMap((g) => g.shapes), ...cut],
    0,
    L,
  );
  const shapes: EShape[] = [...geometry, Ln('thick', 0, Z0, L, Z0), ...levelAnnotations(levels, 0, L)];
  const ticks = cutWalls.filter((s) => s > 0.005 && s < L - 0.005);
  if (ticks.length >= 2) shapes.push(...chain(ticks, Z0 - 0.3, -0.3, false));
  return { key: `section:${sec.id}`, title: `Coupe ${sec.name}-${sec.name}`, shapes, box: boxOf(shapes) };
}

export const FACADES = ['nord', 'est', 'sud', 'ouest'];

/** Façade vue de l'extérieur (0 = nord, 1 = est, 2 = sud, 3 = ouest), tous niveaux. */
export function facadeDrawing(
  doc: Project,
  dir: number,
  levelId?: string,
  roomsOf?: (l: Level) => Room[],
): ElevDrawing | null {
  const r = (doc.settings.north * Math.PI) / 180;
  const N = { x: Math.sin(r), y: -Math.cos(r) };
  const E = { x: -N.y, y: N.x };
  const outward = [N, E, { x: -N.x, y: -N.y }, { x: -E.x, y: -E.y }][dir % 4];
  const v = { x: -outward.x, y: -outward.y };
  const f: Frame = { o: { x: 0, y: 0 }, u: { x: -v.y, y: v.x }, v };
  const final = doc.settings.render === 'final';
  const levels = sortedLevels(doc);
  const groups: Group[] = [];
  levels.forEach((lv0, li) => {
    const lv = levelFor(lv0, final);
    for (const w of lv.walls) {
      const g = wallBeyond(lv, w, f, lv0.elevation, final, false);
      if (g) groups.push(g);
    }
    // nez de dalle entre deux niveaux
    if (li > 0 && roomsOf) {
      for (const r of final ? computeRooms(lv) : roomsOf(lv0)) {
        const ss = r.poly.map((p) => S(f, p));
        const ds = r.poly.map((p) => D(f, p));
        groups.push({
          depth: min(ds),
          mean: ds.reduce((a, b) => a + b, 0) / ds.length,
          shapes: [R(min(ss), lv0.elevation - SLAB, max(ss), lv0.elevation, 'paper', 'thin')],
        });
      }
    }
  });
  if (!groups.length) return null;
  groups.sort(farFirst);
  const all = groups.flatMap((g) => g.shapes);
  const xs = all.flatMap((sh) => (sh.t === 'poly' ? sh.pts.map((p) => p[0]) : []));
  const s0 = min(xs);
  const s1 = max(xs);
  const Z0 = levels[0].elevation;
  const shapes: EShape[] = [
    R(s0 - 1, Z0 - 0.3, s1 + 1, Z0, 'ground', 'none'),
    ...all,
    Ln('thick', s0 - 1, Z0, s1 + 1, Z0),
    ...levelAnnotations(levels, s0 - 1, s1 + 0.6),
    ...chain([s0, s1], Z0 - 0.3, -0.3, false),
  ];
  // repère sur le plan : devant la façade du niveau affiché
  const lv = levels.find((l) => l.id === levelId) ?? levels[0];
  const pts = lv.walls.flatMap((w) => wallPolygon(lv, w));
  let focus: ElevDrawing['focus'];
  if (pts.length) {
    const ps = pts.map((p) => S(f, p));
    const d0 = min(pts.map((p) => D(f, p))) - 0.4;
    focus = { a: planPt(f, min(ps), d0), b: planPt(f, max(ps), d0), v };
  }
  return { key: `facade:${dir}`, title: `Façade ${FACADES[dir % 4]}`, shapes, box: boxOf(shapes), focus };
}

// ---------- liste des vues ----------

export function elevationEntries(doc: Project, level: Level, rooms: Room[]): ElevEntry[] {
  const out: ElevEntry[] = [];
  rooms.forEach((r, ri) => {
    const name = r.name || `Pièce ${ri + 1}`;
    const seen = new Map<string, number>();
    r.sides.forEach((sd, si) => {
      const len = Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y);
      const u = unit(sd.a, sd.b);
      const c = compass({ x: u.y, y: -u.x }, doc.settings.north);
      const k = (seen.get(c) ?? 0) + 1;
      seen.set(c, k);
      out.push({
        key: `wall:${level.id}:${ri}:${si}`,
        label: `Mur ${c}${k > 1 ? ` (${k})` : ''} — ${fmt(len)} m`,
        group: name,
        target: { kind: 'wall', levelId: level.id, anchor: r.label, wallId: sd.wallIds[0], side: si },
        room: ri,
        side: si,
      });
    });
  });
  for (const s of doc.sections)
    out.push({
      key: `section:${s.id}`,
      label: `Coupe ${s.name}-${s.name}`,
      group: 'Coupes',
      target: { kind: 'section', id: s.id },
    });
  if (doc.levels.some((l) => l.walls.length)) {
    FACADES.forEach((n, i) =>
      out.push({ key: `facade:${i}`, label: `Façade ${n}`, group: 'Façades', target: { kind: 'facade', dir: i } }),
    );
  }
  return out;
}

/** Retrouve la vue demandée après une modification du plan (les pièces sont recalculées). */
export function findEntry(entries: ElevEntry[], t: ElevTarget | null, rooms: Room[]): ElevEntry | undefined {
  if (!t) return undefined;
  if (t.kind === 'section') return entries.find((e) => e.target.kind === 'section' && e.target.id === t.id);
  if (t.kind === 'facade') return entries.find((e) => e.target.kind === 'facade' && e.target.dir === t.dir);
  const walls = entries.filter((e) => e.target.kind === 'wall' && e.target.levelId === t.levelId);
  let ri = -1;
  rooms.forEach((r, i) => {
    if (pointInPoly(t.anchor, r.poly) && (ri < 0 || r.area < rooms[ri].area)) ri = i;
  });
  const has = (e: ElevEntry) => rooms[e.room!]?.sides[e.side!]?.wallIds.includes(t.wallId);
  return (
    walls.find((e) => e.room === ri && has(e)) ??
    walls.find((e) => e.room === ri && e.side === t.side) ??
    walls.find(has)
  );
}

/** Face de pièce contre laquelle un objet est posé (pour afficher son élévation). */
export function sideOfItem(rooms: Room[], it: Item): { room: number; side: number } | null {
  const cs = itemCorners(it);
  const r = (it.rot * Math.PI) / 180;
  const front = { x: -Math.sin(r), y: Math.cos(r) };
  let best: { room: number; side: number; q: number; facing: number } | null = null;
  rooms.forEach((room, ri) => {
    if (!pointInPoly({ x: it.x, y: it.y }, room.poly)) return;
    room.sides.forEach((sd, si) => {
      const len = Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y);
      const u = unit(sd.a, sd.b);
      const n = { x: -u.y, y: u.x };
      const qs = cs.map((p) => (p.x - sd.a.x) * n.x + (p.y - sd.a.y) * n.y);
      const ss = cs.map((p) => (p.x - sd.a.x) * u.x + (p.y - sd.a.y) * u.y);
      if (max(ss) < 0.01 || min(ss) > len - 0.01 || max(qs) <= 0.005 || min(qs) > 0.15) return;
      const cand = { room: ri, side: si, q: min(qs), facing: front.x * n.x + front.y * n.y };
      if (!best || cand.q < best.q - 1e-3 || (Math.abs(cand.q - best.q) <= 1e-3 && cand.facing > best.facing))
        best = cand;
    });
  });
  const b = best as { room: number; side: number } | null;
  return b ? { room: b.room, side: b.side } : null;
}

/** Dessin d'une entrée de la liste. */
export function buildDrawing(
  doc: Project,
  e: ElevEntry,
  level: Level,
  rooms: Room[],
  roomsOf: (l: Level) => Room[],
): ElevDrawing | null {
  const t = e.target;
  if (t.kind === 'wall') return wallElevation(doc, level, rooms, e.room!, e.side!);
  if (t.kind === 'section') {
    const s = doc.sections.find((x) => x.id === t.id);
    return s ? sectionDrawing(doc, s, roomsOf) : null;
  }
  return facadeDrawing(doc, t.dir, level.id, roomsOf);
}

/** Les faces d'une pièce qui portent quelque chose (ouverture, meuble, équipement) : pour l'export. */
export function furnishedSides(level: Level, room: Room): number[] {
  const out: number[] = [];
  room.sides.forEach((sd, si) => {
    const len = Math.hypot(sd.b.x - sd.a.x, sd.b.y - sd.a.y);
    const u = unit(sd.a, sd.b);
    const n = { x: -u.y, y: u.x };
    const hasOpening = level.openings.some((o) => sd.wallIds.includes(o.wallId));
    const hasItem = level.items.some((it) => {
      const cs = itemCorners(it);
      const qs = cs.map((p) => (p.x - sd.a.x) * n.x + (p.y - sd.a.y) * n.y);
      const ss = cs.map((p) => (p.x - sd.a.x) * u.x + (p.y - sd.a.y) * u.y);
      return (
        min(qs) <= 0.15 &&
        max(qs) > 0.005 &&
        max(ss) > 0.01 &&
        min(ss) < len - 0.01 &&
        pointInPoly({ x: it.x, y: it.y }, room.poly)
      );
    });
    if (hasOpening || hasItem) out.push(si);
  });
  return out;
}
