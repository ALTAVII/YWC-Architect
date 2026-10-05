import type { jsPDF } from 'jspdf';
import { autoDimensions } from './autodims';
import { symbol } from './catalog';
import { EShape, ElevDrawing, Fill, Pen } from './elevation';
import {
  Dimension,
  Item,
  Level,
  Pt,
  Section,
  Status,
  statusOf,
  summary,
  wallDir,
  wallLength,
  wallPolygon,
} from './model';
import { Room, pointInPoly } from './rooms';

export interface PdfPage {
  level: Level;
  rooms: Room[];
}

/** 'walls' : longueur de chaque mur ; 'interior' / 'exterior' / 'all' : cotation automatique */
export type PdfDims = 'none' | 'walls' | 'interior' | 'exterior' | 'all';

/** Photo du reportage, déjà décodée (taille en pixels pour garder ses proportions). */
export interface PdfPhoto {
  num: number;
  dataUrl: string;
  w: number;
  h: number;
  /** pièce et niveau */
  place: string;
  caption: string;
  date?: string;
}

export interface ViewGroup {
  title: string;
  drawings: ElevDrawing[];
}

export interface PdfOptions {
  title: string;
  /** direction du nord (degrés) pour la flèche */
  north: number;
  /** ajoute le nom du niveau au titre */
  levelNames: boolean;
  /** dénominateur de l'échelle (50 = 1/50) ; 0 = automatique */
  scale: number;
  format: 'a4' | 'a3';
  dims: PdfDims;
  /** traits de coupe à reporter sur les plans */
  sections?: Section[];
  /** numéros des photos à repérer sur les plans (reportage photo) */
  photoNumbers?: Map<string, number>;
  /** coupes, façades et élévations, mises en page à la suite des plans (une échelle par groupe) */
  views?: ViewGroup[];
  /** vues 3D mémorisées, avant le reportage photo */
  shots?: PdfPhoto[];
  /** reportage photo, à la fin */
  photos?: PdfPhoto[];
}

export const SCALES = [10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 500];

const MARGIN = 10; // mm
const TITLE_H = 22; // hauteur du cartouche, mm
const COLORS: Record<Status, [number, number, number]> = {
  existing: [58, 63, 75],
  demolish: [242, 194, 48],
  new: [217, 71, 63],
};
const STATUS_NAMES: Record<Status, string> = { existing: 'Existant', demolish: 'À démolir', new: 'À construire' };

type V = [number, number];

/** Cotes automatiques d'une page (null pour 'none' et 'walls'). */
function pageDims(page: PdfPage, dims: PdfDims) {
  return dims === 'none' || dims === 'walls' ? null : autoDimensions(page.level, page.rooms, dims);
}

/** Étendue (m) de tout ce qui sera dessiné, tous niveaux exportés confondus (pages superposables). */
function bounds(
  pages: PdfPage[],
  dims: PdfDims,
  pins: boolean,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const pts: Pt[] = [];
  for (const page of pages) {
    collect(page.level, pts);
    const auto = pageDims(page, dims);
    if (auto) collectDims(auto.dims, pts);
    if (pins)
      for (const ph of page.level.photos)
        pts.push({ x: ph.p.x - 0.4, y: ph.p.y - 0.4 }, { x: ph.p.x + 0.4, y: ph.p.y + 0.4 });
  }
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function collect(project: Level, pts: Pt[]): void {
  for (const w of project.walls) pts.push(...wallPolygon(project, w));
  for (const it of project.items) {
    const r = Math.hypot(it.w, it.d) / 2;
    pts.push({ x: it.x - r, y: it.y - r }, { x: it.x + r, y: it.y + r });
  }
  collectDims(project.dimensions, pts);
}

function collectDims(dims: Dimension[], pts: Pt[]): void {
  for (const d of dims) {
    const len = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) || 1;
    const n = { x: -(d.b.y - d.a.y) / len, y: (d.b.x - d.a.x) / len };
    const o = d.offset + (d.offset >= 0 ? 0.3 : -0.3);
    pts.push(d.a, d.b, { x: d.a.x + n.x * o, y: d.a.y + n.y * o }, { x: d.b.x + n.x * o, y: d.b.y + n.y * o });
  }
}

/** Tronque le segment p0→p1 à l'intérieur d'un polygone convexe (Cyrus–Beck). */
function clipToConvex(p0: V, p1: V, poly: V[]): [V, V] | null {
  const c: V = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const sign = Math.sign(ex * (c[1] - a[1]) - ey * (c[0] - a[0])) || 1;
    const s0 = sign * (ex * (p0[1] - a[1]) - ey * (p0[0] - a[0]));
    const s1 = sign * (ex * (p1[1] - a[1]) - ey * (p1[0] - a[0]));
    const den = s1 - s0;
    if (Math.abs(den) < 1e-12) {
      if (s0 < 0) return null;
    } else if (den > 0) {
      t0 = Math.max(t0, -s0 / den);
    } else {
      t1 = Math.min(t1, -s0 / den);
    }
    if (t0 > t1) return null;
  }
  const at = (t: number): V => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
  return [at(t0), at(t1)];
}

/** Choisit la plus grande échelle standard qui fait tenir le dessin dans la zone (mm). */
export function autoScale(pages: PdfPage[], format: 'a4' | 'a3', dims: PdfDims = 'walls', pins = false): number | null {
  const b = bounds(pages, dims, pins);
  if (!b) return null;
  const { w, h } = layout(b, format);
  const wm = b.maxX - b.minX;
  const hm = b.maxY - b.minY;
  for (const s of SCALES) {
    if ((wm * 1000) / s <= w && (hm * 1000) / s <= h) return s;
  }
  return null;
}

const SIZES = { a4: [210, 297], a3: [297, 420] } as const;

function layout(b: ReturnType<typeof bounds>, format: 'a4' | 'a3') {
  const [short, long] = SIZES[format];
  const landscape = b ? b.maxX - b.minX >= b.maxY - b.minY : true;
  const pw = landscape ? long : short;
  const ph = landscape ? short : long;
  return { landscape, pw, ph, w: pw - 2 * MARGIN, h: ph - 2 * MARGIN - TITLE_H - 4 };
}

/**
 * Génère et télécharge le PDF. Retourne un message d'erreur, ou null si tout va bien.
 * jsPDF (lourd) n'est chargé qu'à la première exportation.
 */
export async function exportPdf(pages: PdfPage[], opts: PdfOptions): Promise<string | null> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const out: { doc?: jsPDF } = {};
  const sheet = (landscape: boolean): jsPDF => {
    const orientation = landscape ? 'landscape' : 'portrait';
    if (!out.doc) {
      out.doc = new JsPDF({ orientation, unit: 'mm', format: opts.format });
      out.doc.setProperties({ title: opts.title });
    } else out.doc.addPage(opts.format, orientation);
    return out.doc;
  };

  if (pages.length) {
    const pins = !!opts.photoNumbers;
    const b = bounds(pages, opts.dims, pins);
    if (!b) return 'Le plan est vide.';
    const { landscape, pw, ph, w: areaW, h: areaH } = layout(b, opts.format);
    const denom = opts.scale || autoScale(pages, opts.format, opts.dims, pins);
    if (!denom) return 'Le plan est trop grand pour ce format, même à 1/500. Choisissez A3.';
    const k = 1000 / denom; // mm de papier par mètre
    const drawW = (b.maxX - b.minX) * k;
    const drawH = (b.maxY - b.minY) * k;
    if (drawW > areaW + 1e-6 || drawH > areaH + 1e-6) {
      return `Le plan ne tient pas au 1/${denom} sur ${opts.format.toUpperCase()} (${drawW.toFixed(0)} × ${drawH.toFixed(0)} mm pour ${areaW.toFixed(0)} × ${areaH.toFixed(0)} mm). Choisissez une échelle plus petite ou un format plus grand.`;
    }
    const x0 = MARGIN + (areaW - drawW) / 2;
    const y0 = MARGIN + (areaH - drawH) / 2;
    const P = (p: Pt): V => [x0 + (p.x - b.minX) * k, y0 + (p.y - b.minY) * k];
    for (const page of pages) drawPage(sheet(landscape), page, opts, { P, k, denom, pw, ph });
  }
  for (const g of opts.views ?? []) {
    if (!g.drawings.length) continue;
    const err = drawViews(sheet, g.drawings, g.title, opts);
    if (err) return err;
  }
  if (opts.shots?.length) {
    const n = opts.shots.length;
    const cfg = {
      cols: 1,
      rows: 2,
      badge: false,
      title: `Vues 3D — ${opts.title || 'Projet'}`,
      count: `${n} vue${n > 1 ? 's' : ''}`,
    };
    drawPhotos(sheet, opts.shots, opts, cfg);
  }
  if (opts.photos?.length) {
    const n = opts.photos.length;
    const cfg = {
      cols: 2,
      rows: 3,
      badge: true,
      title: `Reportage photo — ${opts.title || 'Projet'}`,
      count: `${n} photo${n > 1 ? 's' : ''}`,
    };
    drawPhotos(sheet, opts.photos, opts, cfg);
  }
  if (!out.doc) return 'Rien à exporter.';

  const name =
    (opts.title || 'plan')
      .replace(/[^\w\-À-ÿ ]+/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'plan';
  out.doc.save(`${name}.pdf`);
  return null;
}

interface Frame {
  P: (p: Pt) => V;
  k: number;
  denom: number;
  pw: number;
  ph: number;
}

function drawPage(doc: jsPDF, page: PdfPage, opts: PdfOptions, { P, k, denom, pw, ph }: Frame): void {
  const { level: project, rooms } = page;
  const auto = pageDims(page, opts.dims);

  const poly = (pts: V[], style: 'F' | 'S' | 'FD') => {
    const rel = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
    doc.lines(rel, pts[0][0], pts[0][1], [1, 1], style, true);
  };
  const line = (a: V, c: V) => doc.line(a[0], a[1], c[0], c[1]);
  const text = (str: string, at: V, angleScreen = 0, align: 'left' | 'center' | 'right' = 'center', lift = 0) => {
    // angleScreen : angle à l'écran (sens horaire, y vers le bas) ; jsPDF tourne dans l'autre sens
    let a = angleScreen;
    if (a > Math.PI / 2) a -= Math.PI;
    if (a < -Math.PI / 2) a += Math.PI;
    // lift : décalage (mm) vers le « haut » du texte une fois redressé
    doc.text(str, at[0] + Math.sin(a) * lift, at[1] - Math.cos(a) * lift, { align, angle: (-a * 180) / Math.PI });
  };

  // ---------- cadre ----------
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  doc.rect(MARGIN / 2, MARGIN / 2, pw - MARGIN, ph - MARGIN);

  // ---------- pièces ----------
  doc.setFillColor(232, 240, 253);
  for (const r of rooms) poly(r.inner.map(P), 'F');

  // ---------- murs ----------
  for (const w of project.walls) {
    const pts = wallPolygon(project, w).map(P);
    const st = statusOf(w);
    doc.setFillColor(...COLORS[st]);
    doc.setDrawColor(40);
    doc.setLineWidth(0.15);
    poly(pts, st === 'existing' ? 'F' : 'FD');
    if (st === 'demolish') {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      doc.setLineWidth(0.12);
      for (let c = minX - (maxY - minY); c < maxX; c += 1.4) {
        const seg = clipToConvex([c, maxY], [c + (maxY - minY), minY], pts);
        if (seg) line(seg[0], seg[1]);
      }
    }
  }

  // ---------- ouvertures ----------
  for (const o of project.openings) {
    const w = project.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };
    const c = { x: w.a.x + d.x * o.pos, y: w.a.y + d.y * o.pos };
    const hw = o.width / 2;
    const ht = w.thickness / 2 + 0.002;
    const rect = (half: number): V[] =>
      [
        { x: c.x - d.x * hw + n.x * half, y: c.y - d.y * hw + n.y * half },
        { x: c.x + d.x * hw + n.x * half, y: c.y + d.y * hw + n.y * half },
        { x: c.x + d.x * hw - n.x * half, y: c.y + d.y * hw - n.y * half },
        { x: c.x - d.x * hw - n.x * half, y: c.y - d.y * hw - n.y * half },
      ].map(P);
    doc.setFillColor(255, 255, 255);
    poly(rect(ht), 'F');
    doc.setDrawColor(40);
    doc.setLineWidth(0.2);
    if (o.kind === 'window') {
      poly(rect(w.thickness / 2), 'S');
      const m = rect(0.004);
      line(m[0], m[1]);
    } else {
      const hinge = { x: c.x - d.x * hw, y: c.y - d.y * hw };
      line(P(hinge), P({ x: hinge.x + n.x * o.width, y: hinge.y + n.y * o.width }));
      const a0 = Math.atan2(d.y, d.x);
      const arc: V[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = a0 + (i / 16) * (Math.PI / 2);
        arc.push(P({ x: hinge.x + Math.cos(a) * o.width, y: hinge.y + Math.sin(a) * o.width }));
      }
      doc.setLineWidth(0.1);
      for (let i = 0; i < arc.length - 1; i++) line(arc[i], arc[i + 1]);
    }
  }

  // ---------- meubles et équipements ----------
  for (const it of project.items) drawItem(doc, it, P, k);

  // ---------- cotes des murs ----------
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(29, 35, 48);
  if (opts.dims !== 'none') {
    for (const w of project.walls) {
      if (auto?.covered.has(w.id)) continue;
      const L = wallLength(w);
      if (L * k < 12) continue;
      const d = wallDir(w);
      const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
      const off = w.thickness / 2 + 3.4 / k;
      // côté extérieur : celui dont le point n'est dans aucune pièce
      let n = { x: -d.y, y: d.x };
      const probe = (sgn: number) => ({ x: m.x + n.x * off * sgn, y: m.y + n.y * off * sgn });
      if (rooms.some((r) => pointInPoly(probe(1), r.poly)) && !rooms.some((r) => pointInPoly(probe(-1), r.poly))) {
        n = { x: -n.x, y: -n.y };
      }
      // le texte s'étend vers son « haut » : s'il pointe vers le mur, on l'éloigne d'une hauteur de texte
      let a = Math.atan2(d.y, d.x);
      if (a > Math.PI / 2) a -= Math.PI;
      if (a < -Math.PI / 2) a += Math.PI;
      const towardWall = Math.sin(a) * n.x - Math.cos(a) * n.y < 0;
      const o2 = off + (towardWall ? 2.2 / k : 0);
      text(L.toFixed(2).replace('.', ',') + ' m', P({ x: m.x + n.x * o2, y: m.y + n.y * o2 }), a);
    }
  }

  // ---------- cotes manuelles et automatiques ----------
  const placed: Box[] = [];
  const manual = new Set(project.dimensions);
  doc.setTextColor(13, 122, 95);
  doc.setDrawColor(13, 122, 95);
  for (const dm of [...project.dimensions, ...(auto?.dims ?? [])]) {
    doc.setLineWidth(manual.has(dm) ? 0.18 : 0.13);
    const len = Math.hypot(dm.b.x - dm.a.x, dm.b.y - dm.a.y);
    if (len < 1e-6) continue;
    const u = { x: (dm.b.x - dm.a.x) / len, y: (dm.b.y - dm.a.y) / len };
    const n = { x: -u.y, y: u.x };
    const sgn = dm.offset >= 0 ? 1 : -1;
    const q0 = { x: dm.a.x + n.x * dm.offset, y: dm.a.y + n.y * dm.offset };
    const q1 = { x: dm.b.x + n.x * dm.offset, y: dm.b.y + n.y * dm.offset };
    const ext = (from: Pt, to: Pt) =>
      line(
        P({ x: from.x + n.x * 0.05 * sgn, y: from.y + n.y * 0.05 * sgn }),
        P({ x: to.x + n.x * 0.12 * sgn, y: to.y + n.y * 0.12 * sgn }),
      );
    ext(dm.a, q0);
    ext(dm.b, q1);
    line(P(q0), P(q1));
    const tick = 1.2; // mm
    const ua = { x: u.x - u.y, y: u.y + u.x };
    for (const q of [P(q0), P(q1)]) {
      doc.line(q[0] - ua.x * tick, q[1] - ua.y * tick, q[0] + ua.x * tick, q[1] + ua.y * tick);
    }
    doc.setFont('helvetica', manual.has(dm) ? 'bold' : 'normal');
    const mid = P({ x: (q0.x + q1.x) / 2, y: (q0.y + q1.y) / 2 });
    const label = len.toFixed(2).replace('.', ',') + (manual.has(dm) ? ' m' : '');
    text(label, mid, Math.atan2(u.y, u.x), 'center', freeLift(doc, placed, label, mid, Math.atan2(u.y, u.x), 1.2));
    doc.setFont('helvetica', 'normal');
  }

  // ---------- noms de pièces ----------
  doc.setTextColor(29, 35, 48);
  for (const r of rooms) {
    const xs = r.inner.map((p) => p.x * k);
    const ys = r.inner.map((p) => p.y * k);
    if (Math.max(...xs) - Math.min(...xs) < 14 || Math.max(...ys) - Math.min(...ys) < 9) continue;
    const c = P(r.label);
    if (r.name) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      text(r.name, [c[0], c[1] - 1]);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    text(`${r.area.toFixed(2).replace('.', ',')} m²`, [c[0], c[1] + (r.name ? 3.4 : 1)]);
  }

  // ---------- traits de coupe ----------
  for (const sec of opts.sections ?? []) {
    const a = P(sec.a);
    const b = P(sec.b);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const v = [u[1], -u[0]];
    doc.setDrawColor(122, 63, 176);
    doc.setFillColor(122, 63, 176);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([3, 1, 0.5, 1], 0);
    line(a, b);
    doc.setLineDashPattern([], 0);
    doc.setLineWidth(0.6);
    const e = Math.min(4, L / 3);
    line(a, [a[0] + u[0] * e, a[1] + u[1] * e]);
    line(b, [b[0] - u[0] * e, b[1] - u[1] * e]);
    doc.setLineWidth(0.25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(122, 63, 176);
    for (const [p, sgn] of [
      [a, -1],
      [b, 1],
    ] as [V, number][]) {
      const tip: V = [p[0] + v[0] * 4, p[1] + v[1] * 4];
      line(p, tip);
      doc.triangle(
        tip[0] + v[0] * 0.6,
        tip[1] + v[1] * 0.6,
        tip[0] - v[0] * 1.6 + u[0] * 1.1,
        tip[1] - v[1] * 1.6 + u[1] * 1.1,
        tip[0] - v[0] * 1.6 - u[0] * 1.1,
        tip[1] - v[1] * 1.6 - u[1] * 1.1,
        'F',
      );
      doc.text(sec.name, p[0] + u[0] * sgn * 2.8 + v[0] * 1.8, p[1] + u[1] * sgn * 2.8 + v[1] * 1.8 + 1, {
        align: 'center',
      });
    }
  }
  doc.setFont('helvetica', 'normal');

  // ---------- repères des photos ----------
  if (opts.photoNumbers) {
    for (const ph of project.photos) {
      const c = P(ph.p);
      if (ph.dir !== undefined) {
        const a = ((ph.dir - 90) * Math.PI) / 180;
        const fan: V[] = [c];
        for (let i = 0; i <= 8; i++)
          fan.push([c[0] + Math.cos(a - 0.5 + i / 8) * 7, c[1] + Math.sin(a - 0.5 + i / 8) * 7]);
        doc.setFillColor(251, 224, 200);
        doc.setDrawColor(232, 131, 58);
        doc.setLineWidth(0.15);
        poly(fan, 'FD');
      }
      doc.setFillColor(232, 131, 58);
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.3);
      doc.circle(c[0], c[1], 2.1, 'FD');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.text(String(opts.photoNumbers.get(ph.id) ?? ''), c[0], c[1] + 0.8, { align: 'center' });
    }
    doc.setFont('helvetica', 'normal');
  }

  // ---------- barre d'échelle ----------
  const barM = denom <= 50 ? 1 : denom <= 150 ? 2 : 5;
  const bx = MARGIN + 4;
  const by = ph - MARGIN - TITLE_H - 3;
  doc.setDrawColor(29, 35, 48);
  doc.setLineWidth(0.3);
  doc.setFillColor(29, 35, 48);
  for (let i = 0; i < barM; i++) {
    doc.rect(bx + i * k, by - 1.2, k, 1.2, i % 2 ? 'S' : 'FD');
  }
  doc.setFontSize(7);
  doc.setTextColor(29, 35, 48);
  text('0', [bx, by + 2.5]);
  text(`${barM} m`, [bx + barM * k, by + 2.5]);

  // ---------- cartouche ----------
  const cy = ph - MARGIN - TITLE_H;
  const cw = pw - 2 * MARGIN;
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  doc.rect(MARGIN, cy, cw, TITLE_H);
  const c1 = MARGIN + cw * 0.5;
  const c2 = MARGIN + cw * 0.75;
  line([c1, cy], [c1, cy + TITLE_H]);
  line([c2, cy], [c2, cy + TITLE_H]);

  doc.setTextColor(29, 35, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  text((opts.title || 'Plan') + (opts.levelNames ? ` — ${project.name}` : ''), [MARGIN + 4, cy + 9], 0, 'left');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const s = summary(project);
  const total = rooms.reduce((a, r) => a + r.area, 0);
  const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const info = [
    [
      pl(s.walls, 'mur', 'murs'),
      pl(s.doors, 'porte', 'portes'),
      pl(s.windows, 'fenêtre', 'fenêtres'),
      pl(s.items, 'équipement', 'équipements'),
    ].join(' · '),
  ];
  if (rooms.length) info.push(`Surface utile : ${total.toFixed(2).replace('.', ',')} m²`);
  info.forEach((t, i) => text(t, [MARGIN + 4, cy + 14.5 + i * 4], 0, 'left'));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  text(`Échelle 1/${denom}`, [(c1 + c2) / 2, cy + 9]);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  text(new Date().toLocaleDateString('fr-FR'), [(c1 + c2) / 2, cy + 15]);
  text(`Format ${opts.format.toUpperCase()}`, [(c1 + c2) / 2, cy + 19]);

  // légende des phases
  const used = new Set([...project.walls.map(statusOf), ...project.items.map(statusOf)]);
  const legend: Status[] = (['existing', 'demolish', 'new'] as Status[]).filter((st) => used.has(st));
  doc.setFontSize(8);
  text('Légende', [c2 + 4, cy + 5], 0, 'left');
  legend.forEach((st, i) => {
    const y = cy + 9 + i * 4.3;
    doc.setFillColor(...COLORS[st]);
    doc.setDrawColor(40);
    doc.setLineWidth(0.15);
    doc.rect(c2 + 4, y - 2.6, 5, 3, 'FD');
    text(STATUS_NAMES[st], [c2 + 11, y], 0, 'left');
  });

  drawNorth(doc, pw - MARGIN - 9, MARGIN + 9, opts.north);
}

function drawNorth(doc: jsPDF, cx: number, cy: number, north: number): void {
  const a = (north * Math.PI) / 180;
  const rot = (x: number, y: number): [number, number] => [
    cx + x * Math.cos(a) - y * Math.sin(a),
    cy + x * Math.sin(a) + y * Math.cos(a),
  ];
  doc.setDrawColor(120);
  doc.setLineWidth(0.2);
  doc.setFillColor(255, 255, 255);
  doc.circle(cx, cy, 6, 'FD');
  doc.setFillColor(217, 71, 63);
  const [p0, p1, p2, p3] = [rot(0, -5), rot(2.2, 1.6), rot(0, 0), rot(-2.2, 1.6)];
  doc.lines(
    [
      [p1[0] - p0[0], p1[1] - p0[1]],
      [p2[0] - p1[0], p2[1] - p1[1]],
      [p3[0] - p2[0], p3[1] - p2[1]],
    ],
    p0[0],
    p0[1],
    [1, 1],
    'F',
    true,
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(29, 35, 48);
  const t = rot(0, 3.8);
  doc.text('N', t[0], t[1] + 1, { align: 'center' });
}

const INK: Record<Status, [number, number, number]> = {
  existing: [43, 47, 56],
  demolish: [184, 144, 10],
  new: [217, 71, 63],
};

/** Symbole d'un meuble / équipement, en traits vectoriels. */
function drawItem(doc: jsPDF, it: Item, P: (p: Pt) => V, k: number): void {
  const r = (it.rot * Math.PI) / 180;
  const W = (p: Pt): V =>
    P({ x: it.x + p.x * Math.cos(r) - p.y * Math.sin(r), y: it.y + p.x * Math.sin(r) + p.y * Math.cos(r) });
  const st = statusOf(it);
  const ink = INK[st];
  doc.setDrawColor(...ink);
  doc.setLineWidth(0.15);
  if (st === 'demolish') doc.setLineDashPattern([0.8, 0.6], 0);
  for (const s of symbol(it.type, it.w, it.d)) {
    if (s.t === 'text') {
      const sizePt = Math.min(7, s.size * k * 2.835);
      if (sizePt < 3) continue;
      const c = W(s.c);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(sizePt);
      doc.setTextColor(...ink);
      doc.text(s.s, c[0], c[1] + sizePt * 0.12, { align: 'center' });
      continue;
    }
    const fill = s.t === 'line' ? 'none' : (s.fill ?? 'none');
    if (fill === 'ink') doc.setFillColor(...ink);
    else doc.setFillColor(255, 255, 255);
    const style = fill === 'none' ? 'S' : 'FD';
    if (s.t === 'circle') {
      const c = W(s.c);
      doc.circle(c[0], c[1], s.r * k, style);
    } else {
      const pts = s.pts.map(W);
      const rel = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
      doc.lines(rel, pts[0][0], pts[0][1], [1, 1], s.t === 'poly' ? style : 'S', s.t === 'poly');
    }
  }
  doc.setLineDashPattern([], 0);
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Décalage (mm) d'une valeur de cote pour qu'elle ne chevauche pas les valeurs déjà posées. */
function freeLift(doc: jsPDF, placed: Box[], label: string, at: V, angleScreen: number, base: number): number {
  let a = angleScreen;
  if (a > Math.PI / 2) a -= Math.PI;
  if (a < -Math.PI / 2) a += Math.PI;
  const tw = doc.getTextWidth(label) + 0.6;
  const th = doc.getFontSize() * 0.3528 + 0.3;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  // au-dessus de la ligne, sinon au-dessous, puis un cran plus loin de chaque côté
  const lifts = [base, -base - th, base + th, -base - 2 * th];
  for (const [i, lift] of lifts.entries()) {
    const cx = at[0] + Math.sin(a) * (lift + th / 2);
    const cy = at[1] - Math.cos(a) * (lift + th / 2);
    const hw = (c * tw + s * th) / 2;
    const hh = (s * tw + c * th) / 2;
    const box = { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
    if (
      i === lifts.length - 1 ||
      !placed.some((q) => q.x0 < box.x1 && box.x0 < q.x1 && q.y0 < box.y1 && box.y0 < q.y1)
    ) {
      placed.push(box);
      return lift;
    }
  }
  return base;
}

// ---------- coupes, façades, élévations ----------

type RGB = [number, number, number];
const INK_RGB: RGB = [43, 47, 56];
const PEN_MM: Record<Pen, number> = { thin: 0.13, normal: 0.25, thick: 0.45, none: 0 };
const CUT_RGB: Record<Status, RGB> = { existing: [74, 80, 92], demolish: [242, 194, 48], new: [217, 71, 63] };
const FILL_RGB: Record<string, RGB> = {
  paper: [255, 255, 255],
  glass: [214, 232, 247],
  ground: [232, 226, 212],
  ink: INK_RGB,
};
const SHEET_H = 12; // cartouche des pages de vues et de photos (mm)
const VIEW_SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500];

const hexRgb = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

function fillRgb(fill: Fill, phase?: Status): RGB | null {
  if (fill === 'none') return null;
  if (fill === 'cut') return CUT_RGB[phase ?? 'existing'];
  if (fill === 'ink') return phase ? INK[phase] : INK_RGB;
  return FILL_RGB[fill] ?? hexRgb(fill);
}

/** Cadre et cartouche simple (titre à gauche, échelle / date à droite). */
function sheetFrame(doc: jsPDF, pw: number, ph: number, title: string, right: string): void {
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([], 0);
  doc.rect(MARGIN / 2, MARGIN / 2, pw - MARGIN, ph - MARGIN);
  const y = ph - MARGIN - SHEET_H;
  doc.rect(MARGIN, y, pw - 2 * MARGIN, SHEET_H);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(29, 35, 48);
  doc.text(title, MARGIN + 4, y + 7.6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`${right} · ${new Date().toLocaleDateString('fr-FR')}`, pw - MARGIN - 4, y + 7.6, { align: 'right' });
}

/** Met en page les vues à une échelle commune, plusieurs par page (pages en paysage). */
function drawViews(
  sheet: (landscape: boolean) => jsPDF,
  views: ElevDrawing[],
  title: string,
  opts: PdfOptions,
): string | null {
  const [short, long] = SIZES[opts.format];
  const pw = long;
  const ph = short;
  const areaW = pw - 2 * MARGIN;
  const areaH = ph - 2 * MARGIN - SHEET_H - 3;
  const PADX = 7;
  const PADY = 3;
  const TITLE = 7;
  const size = (d: ElevDrawing, k: number) => ({
    w: (d.box.s1 - d.box.s0) * k + 2 * PADX,
    h: (d.box.z1 - d.box.z0) * k + 2 * PADY + TITLE,
  });
  const fits = (k: number, hmax: number) => views.every((d) => size(d, k).w <= areaW && size(d, k).h <= hmax);
  // plusieurs vues : de préférence deux rangées par page ; une vue seule prend la page
  const denom =
    (views.length > 1 ? VIEW_SCALES.find((s) => fits(1000 / s, areaH / 2)) : undefined) ??
    VIEW_SCALES.find((s) => fits(1000 / s, areaH));
  if (!denom) return 'Une coupe ou une façade est trop grande pour ce format, même à 1/500. Choisissez A3.';
  const k = 1000 / denom;
  let doc = sheet(true);
  sheetFrame(doc, pw, ph, title, `Échelle 1/${denom}`);
  let x = MARGIN;
  let y = MARGIN;
  let rowH = 0;
  for (const d of views) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const c = size(d, k);
    const w = Math.max(c.w, doc.getTextWidth(d.title) + 2 * PADX);
    if (x + w > MARGIN + areaW + 1e-6 && x > MARGIN) {
      x = MARGIN;
      y += rowH;
      rowH = 0;
    }
    if (y + c.h > MARGIN + areaH + 1e-6 && y > MARGIN) {
      doc = sheet(true);
      sheetFrame(doc, pw, ph, title, `Échelle 1/${denom}`);
      x = MARGIN;
      y = MARGIN;
      rowH = 0;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(29, 35, 48);
    doc.text(d.title, x + PADX, y + 5);
    drawView(doc, d, x + PADX, y + TITLE + PADY, k);
    x += w;
    rowH = Math.max(rowH, c.h);
  }
  return null;
}

/** Dessine une vue : papier = (x0 + (s − s0)·k, y0 + (z1 − z)·k). */
function drawView(doc: jsPDF, d: ElevDrawing, x0: number, y0: number, k: number): void {
  const X = (s: number) => x0 + (s - d.box.s0) * k;
  const Y = (z: number) => y0 + (d.box.z1 - z) * k;
  const placed: Box[] = [];
  for (const sh of d.shapes) {
    if (sh.t === 'poly' || sh.t === 'line') {
      const pts: V[] = sh.pts.map(([s, z]) => [X(s), Y(z)]);
      const fill = sh.t === 'poly' ? fillRgb(sh.fill, sh.phase) : null;
      const cut = sh.t === 'poly' && sh.fill === 'cut';
      const w = cut && sh.pen !== 'none' ? 0.35 : PEN_MM[sh.pen ?? 'normal'];
      if (fill) doc.setFillColor(...fill);
      if (w) {
        doc.setLineWidth(w);
        doc.setDrawColor(...(cut ? INK_RGB : INK[sh.phase ?? 'existing']));
      }
      doc.setLineDashPattern(sh.dash ? [1, 0.6] : [], 0);
      const style = fill && w ? 'FD' : fill ? 'F' : w ? 'S' : null;
      if (style && pts.length > 1) {
        const rel = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
        doc.lines(rel, pts[0][0], pts[0][1], [1, 1], sh.t === 'poly' ? style : 'S', sh.t === 'poly');
      }
      doc.setLineDashPattern([], 0);
      if (cut && sh.phase === 'demolish') {
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const hy = Math.max(...ys) - Math.min(...ys);
        doc.setDrawColor(...INK_RGB);
        doc.setLineWidth(0.12);
        for (let c = Math.min(...xs) - hy; c < Math.max(...xs); c += 1.4) {
          const seg = clipToConvex([c, Math.max(...ys)], [c + hy, Math.min(...ys)], pts);
          if (seg) doc.line(seg[0][0], seg[0][1], seg[1][0], seg[1][1]);
        }
      }
    } else if (sh.t === 'circle') {
      const fill = fillRgb(sh.fill, sh.phase);
      const w = PEN_MM[sh.pen ?? 'normal'];
      if (fill) doc.setFillColor(...fill);
      doc.setLineWidth(w || 0.1);
      doc.setDrawColor(...INK[sh.phase ?? 'existing']);
      doc.circle(X(sh.c[0]), Y(sh.c[1]), Math.max(0.3, sh.r * k), fill && w ? 'FD' : fill ? 'F' : 'S');
    } else if (sh.t === 'text') {
      doc.setFont('helvetica', sh.bold ? 'bold' : 'normal');
      doc.setFontSize(sh.size);
      doc.setTextColor(...INK_RGB);
      doc.text(sh.s, X(sh.at[0]), Y(sh.at[1]) + sh.size * 0.3528 * 0.35, { align: sh.align ?? 'center' });
    } else if (sh.t === 'level') {
      levelMark(doc, X(sh.at[0]), Y(sh.at[1]), sh.label, sh.sub);
    } else if (sh.t === 'dim') {
      viewDim(doc, sh, X, Y, placed);
    }
  }
  doc.setFont('helvetica', 'normal');
}

function levelMark(doc: jsPDF, x: number, y: number, label: string, sub?: string): void {
  doc.setDrawColor(...INK_RGB);
  doc.setFillColor(...INK_RGB);
  doc.setLineWidth(0.2);
  doc.line(x - 1.5, y, x + 15, y);
  doc.triangle(x, y, x - 1.3, y - 2.1, x + 1.3, y - 2.1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(29, 35, 48);
  doc.text(label, x + 2.2, y - 0.8);
  if (sub) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(107, 114, 128);
    doc.text(sub, x + 2.2, y + 2.6);
  }
}

function viewDim(
  doc: jsPDF,
  sh: Extract<EShape, { t: 'dim' }>,
  X: (s: number) => number,
  Y: (z: number) => number,
  placed: Box[],
): void {
  const len = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]);
  if (len < 1e-4) return;
  const n = [-(sh.b[1] - sh.a[1]) / len, (sh.b[0] - sh.a[0]) / len];
  const A: V = [X(sh.a[0]), Y(sh.a[1])];
  const B: V = [X(sh.b[0]), Y(sh.b[1])];
  const A2: V = [X(sh.a[0] + n[0] * sh.off), Y(sh.a[1] + n[1] * sh.off)];
  const B2: V = [X(sh.b[0] + n[0] * sh.off), Y(sh.b[1] + n[1] * sh.off)];
  const nl = Math.hypot(A2[0] - A[0], A2[1] - A[1]) || 1;
  const ns = [(A2[0] - A[0]) / nl, (A2[1] - A[1]) / nl];
  doc.setDrawColor(13, 122, 95);
  doc.setLineWidth(0.13);
  for (const [p, q] of [
    [A, A2],
    [B, B2],
  ]) {
    doc.line(p[0] + ns[0] * 0.8, p[1] + ns[1] * 0.8, q[0] + ns[0] * 1.2, q[1] + ns[1] * 1.2);
  }
  doc.line(A2[0], A2[1], B2[0], B2[1]);
  const L = Math.hypot(B2[0] - A2[0], B2[1] - A2[1]) || 1;
  const u = [(B2[0] - A2[0]) / L, (B2[1] - A2[1]) / L];
  const ua = [u[0] - u[1], u[1] + u[0]];
  for (const q of [A2, B2]) doc.line(q[0] - ua[0] * 0.9, q[1] - ua[1] * 0.9, q[0] + ua[0] * 0.9, q[1] + ua[1] * 0.9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(13, 122, 95);
  const label = len.toFixed(2).replace('.', ',');
  let a = Math.atan2(u[1], u[0]);
  const mid: V = [(A2[0] + B2[0]) / 2, (A2[1] + B2[1]) / 2];
  const lift = freeLift(doc, placed, label, mid, a, 0.7);
  if (a > Math.PI / 2) a -= Math.PI;
  if (a < -Math.PI / 2) a += Math.PI;
  doc.text(label, mid[0] + Math.sin(a) * lift, mid[1] - Math.cos(a) * lift, {
    align: 'center',
    angle: (-a * 180) / Math.PI,
  });
}

// ---------- reportage photo ----------

const frDate = (iso: string) => {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

interface GridCfg {
  cols: number;
  rows: number;
  /** numéro (pastille et « 1. » devant le titre) : photos du plan, pas les vues 3D */
  badge: boolean;
  title: string;
  count: string;
}

/** Images en grille (portrait) avec titre, date et légende. */
function drawPhotos(sheet: (landscape: boolean) => jsPDF, photos: PdfPhoto[], opts: PdfOptions, cfg: GridCfg): void {
  const [pw, ph] = SIZES[opts.format];
  const { cols, rows } = cfg;
  const gap = 6;
  const capH = 13;
  const areaH = ph - 2 * MARGIN - SHEET_H - 4;
  const cw = (pw - 2 * MARGIN - gap * (cols - 1)) / cols;
  const ch = (areaH - gap * (rows - 1)) / rows;
  let doc: jsPDF | null = null;
  photos.forEach((p, i) => {
    const slot = i % (cols * rows);
    if (slot === 0 || !doc) {
      doc = sheet(false);
      sheetFrame(doc, pw, ph, cfg.title, cfg.count);
    }
    const cx = MARGIN + (slot % cols) * (cw + gap);
    const cy = MARGIN + Math.floor(slot / cols) * (ch + gap);
    const ih = ch - capH;
    const r = Math.min(cw / p.w, ih / p.h);
    const w = p.w * r;
    const h = p.h * r;
    const ix = cx + (cw - w) / 2;
    const iy = cy + (ih - h) / 2;
    doc.addImage(p.dataUrl, 'JPEG', ix, iy, w, h);
    doc.setDrawColor(190);
    doc.setLineWidth(0.1);
    doc.rect(ix, iy, w, h);
    if (cfg.badge) {
      // numéro, comme sur le plan
      doc.setFillColor(232, 131, 58);
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.3);
      doc.circle(ix + 4, iy + 4, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(String(p.num), ix + 4, iy + 5.1, { align: 'center' });
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 35, 48);
    doc.setFontSize(8.5);
    const head = `${cfg.badge ? `${p.num}. ` : ''}${p.place}${p.date ? ` — ${frDate(p.date)}` : ''}`;
    doc.text(doc.splitTextToSize(head, cw)[0], cx, cy + ih + 4.5);
    if (p.caption) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(doc.splitTextToSize(p.caption, cw).slice(0, 2), cx, cy + ih + 8.5);
    }
  });
}
