import { jsPDF } from 'jspdf';
import { symbol } from './catalog';
import { Item, Level, Pt, Status, statusOf, summary, wallDir, wallLength, wallPolygon } from './model';
import { Room, pointInPoly } from './rooms';

export interface PdfPage {
  level: Level;
  rooms: Room[];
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
  wallDims: boolean;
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

/** Étendue (m) de tout ce qui sera dessiné, tous niveaux exportés confondus (pages superposables). */
function bounds(levels: Level[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const pts: Pt[] = [];
  for (const level of levels) collect(level, pts);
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
  for (const d of project.dimensions) {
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
export function autoScale(levels: Level[], format: 'a4' | 'a3'): number | null {
  const b = bounds(levels);
  if (!b) return null;
  const { w, h } = layout(levels, format);
  const wm = b.maxX - b.minX;
  const hm = b.maxY - b.minY;
  for (const s of SCALES) {
    if ((wm * 1000) / s <= w && (hm * 1000) / s <= h) return s;
  }
  return null;
}

const SIZES = { a4: [210, 297], a3: [297, 420] } as const;

function layout(levels: Level[], format: 'a4' | 'a3') {
  const b = bounds(levels);
  const [short, long] = SIZES[format];
  const landscape = b ? b.maxX - b.minX >= b.maxY - b.minY : true;
  const pw = landscape ? long : short;
  const ph = landscape ? short : long;
  return { landscape, pw, ph, w: pw - 2 * MARGIN, h: ph - 2 * MARGIN - TITLE_H - 4 };
}

/** Génère et télécharge le PDF. Retourne un message d'erreur, ou null si tout va bien. */
export function exportPdf(pages: PdfPage[], opts: PdfOptions): string | null {
  const levels = pages.map((p) => p.level);
  const b = bounds(levels);
  if (!b) return 'Le plan est vide.';
  const { landscape, pw, ph, w: areaW, h: areaH } = layout(levels, opts.format);
  const denom = opts.scale || autoScale(levels, opts.format);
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

  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: opts.format });
  doc.setProperties({ title: opts.title });
  pages.forEach((page, i) => {
    if (i > 0) doc.addPage(opts.format, landscape ? 'landscape' : 'portrait');
    drawPage(doc, page, opts, { P, k, denom, pw, ph });
  });

  const name = (opts.title || 'plan').replace(/[^\w\-À-ÿ ]+/g, '').trim().replace(/\s+/g, '-') || 'plan';
  doc.save(`${name}.pdf`);
  return null;
}

interface Frame {
  P: (p: Pt) => V;
  k: number;
  denom: number;
  pw: number;
  ph: number;
}

function drawPage(doc: jsPDF, { level: project, rooms }: PdfPage, opts: PdfOptions, { P, k, denom, pw, ph }: Frame): void {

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
  if (opts.wallDims) {
    for (const w of project.walls) {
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

  // ---------- cotes manuelles ----------
  doc.setTextColor(13, 122, 95);
  doc.setDrawColor(13, 122, 95);
  doc.setLineWidth(0.18);
  for (const dm of project.dimensions) {
    const len = Math.hypot(dm.b.x - dm.a.x, dm.b.y - dm.a.y);
    if (len < 1e-6) continue;
    const u = { x: (dm.b.x - dm.a.x) / len, y: (dm.b.y - dm.a.y) / len };
    const n = { x: -u.y, y: u.x };
    const sgn = dm.offset >= 0 ? 1 : -1;
    const q0 = { x: dm.a.x + n.x * dm.offset, y: dm.a.y + n.y * dm.offset };
    const q1 = { x: dm.b.x + n.x * dm.offset, y: dm.b.y + n.y * dm.offset };
    const ext = (from: Pt, to: Pt) =>
      line(P({ x: from.x + n.x * 0.05 * sgn, y: from.y + n.y * 0.05 * sgn }), P({ x: to.x + n.x * 0.12 * sgn, y: to.y + n.y * 0.12 * sgn }));
    ext(dm.a, q0);
    ext(dm.b, q1);
    line(P(q0), P(q1));
    const tick = 1.2; // mm
    const ua = { x: u.x - u.y, y: u.y + u.x };
    for (const q of [P(q0), P(q1)]) {
      doc.line(q[0] - ua.x * tick, q[1] - ua.y * tick, q[0] + ua.x * tick, q[1] + ua.y * tick);
    }
    doc.setFont('helvetica', 'bold');
    const mid = P({ x: (q0.x + q1.x) / 2, y: (q0.y + q1.y) / 2 });
    text(len.toFixed(2).replace('.', ',') + ' m', mid, Math.atan2(u.y, u.x), 'center', 1.2);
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
    [pl(s.walls, 'mur', 'murs'), pl(s.doors, 'porte', 'portes'), pl(s.windows, 'fenêtre', 'fenêtres'), pl(s.items, 'équipement', 'équipements')].join(' · '),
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
  const rot = (x: number, y: number): [number, number] => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)];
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
  const W = (p: Pt): V => P({ x: it.x + p.x * Math.cos(r) - p.y * Math.sin(r), y: it.y + p.x * Math.sin(r) + p.y * Math.cos(r) });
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
    const fill = s.t === 'line' ? 'none' : s.fill ?? 'none';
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
