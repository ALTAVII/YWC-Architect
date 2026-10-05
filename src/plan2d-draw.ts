// Rendu du plan 2D : fond, grille, murs, pièces, cotes, coupes, photos et aperçu de l'outil courant.
import { autoDimsFor } from './autodims';
import { Shape, catalogEntry, symbol } from './catalog';
import { floorById } from './materials';
import {
  DEFAULTS,
  Dimension,
  Item,
  Level,
  Opening,
  Photo,
  Pt,
  Section,
  Status,
  Wall,
  clampOpening,
  itemCorners,
  photoNumbers,
  statusOf,
  wallDir,
  wallLength,
  wallPolygon,
} from './model';
import type { Plan2D } from './plan2d';
import { Room, roomsOf } from './rooms';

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
  hover: 'rgba(47,123,255,0.65)',
  hoverFill: 'rgba(47,123,255,0.10)',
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

export class PlanPainter {
  constructor(private p: Plan2D) {}

  draw(): void {
    const { ctx, canvas } = this.p;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    this.drawBackground();
    this.drawGrid(W, H);

    const level = this.p.store.level;
    const below = this.p.store.levelBelow;
    if (below) this.drawGhost(below);
    const rooms = roomsOf(this.p.store);
    this.p.placed = [];
    for (const r of rooms) this.drawRoom(r);
    this.drawFocus();
    for (const w of level.walls) this.drawWall(w, false);
    for (const o of level.openings) this.drawOpening(o);
    for (const w of level.walls) if (this.p.isSelected('wall', w.id)) this.drawWall(w, true);
    for (const it of level.items) this.drawItem(it);
    if (this.p.sel?.kind === 'wall') {
      const w = this.p.store.wall(this.p.sel.id);
      if (w) for (const end of ['a', 'b'] as const) this.dot(w[end], 6, '#fff', COLORS.sel);
    }
    const mode = this.p.store.doc.settings.autoDims;
    const auto = mode !== 'none' ? autoDimsFor(level, rooms, mode, this.p.store.version) : null;
    for (const w of level.walls) if (!auto?.covered.has(w.id)) this.drawDimension(w);
    for (const d of level.dimensions) this.drawManualDim(d, this.p.isSelected('dim', d.id));
    if (auto) for (const d of auto.dims) this.drawManualDim(d, false, false, true);
    for (const r of rooms) this.drawRoomLabel(r);
    for (const sec of this.p.store.doc.sections) this.drawSection(sec, this.p.isSelected('section', sec.id));
    const nums = photoNumbers(this.p.store.doc);
    for (const ph of level.photos) this.drawPhoto(ph, nums.get(ph.id) ?? 0);
    this.drawHover();
    this.drawTools();
    this.drawLegend(W);
    this.drawNorth(W);
  }

  private drawBackground(): void {
    const bg = this.p.store.level.background;
    if (!bg) return;
    const src = this.p.store.images[bg.imageId];
    if (!src) return;
    let img = this.p.images.get(bg.imageId);
    if (!img) {
      img = new Image();
      img.onload = () => this.p.invalidate();
      img.src = src;
      this.p.images.set(bg.imageId, img);
    }
    if (!img.complete) return;
    const p = this.p.screen({ x: bg.x, y: bg.y });
    this.p.ctx.save();
    this.p.ctx.globalAlpha = bg.opacity;
    this.p.ctx.drawImage(img, p.x, p.y, bg.pw * bg.mpp * this.p.scale, bg.ph * bg.mpp * this.p.scale);
    this.p.ctx.restore();
  }

  /** Murs du niveau inférieur en transparence, pour superposer les étages. */
  private drawGhost(level: Level): void {
    const { ctx } = this.p;
    ctx.fillStyle = COLORS.ghost;
    for (const w of level.walls) {
      this.path(wallPolygon(level, w).map((p) => this.p.screen(p)));
      ctx.fill();
    }
    for (const it of level.items) {
      if (it.type !== 'stairs') continue;
      this.path(itemCorners(it).map((p) => this.p.screen(p)));
      ctx.strokeStyle = COLORS.ghost;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private drawRoom(r: Room): void {
    const { ctx } = this.p;
    const selected = this.p.isSelected('room', r.id);
    this.path(r.inner.map((p) => this.p.screen(p)));
    ctx.fillStyle = selected ? COLORS.roomSel : (floorById(r.style?.floor)?.tint ?? COLORS.room);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawRoomLabel(r: Room): void {
    const xs = r.inner.map((p) => p.x * this.p.scale);
    const ys = r.inner.map((p) => p.y * this.p.scale);
    if (Math.max(...xs) - Math.min(...xs) < 60 || Math.max(...ys) - Math.min(...ys) < 36) return;
    const { ctx } = this.p;
    const c = this.p.screen(r.label);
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
    const { ctx } = this.p;
    const c = this.p.screen(at);
    const rad = (rotDeg * Math.PI) / 180;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(rad);
    ctx.scale(this.p.scale, this.p.scale);
    ctx.lineWidth = 1.2 / this.p.scale;
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([4 / this.p.scale, 3 / this.p.scale]);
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
      const px = s.size * this.p.scale;
      if (px < 7) continue;
      const wx = at.x + s.c.x * Math.cos(rad) - s.c.y * Math.sin(rad);
      const wy = at.y + s.c.x * Math.sin(rad) + s.c.y * Math.cos(rad);
      const p = this.p.screen({ x: wx, y: wy });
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
    const selected = this.p.isSelected('item', it.id);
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
      const { ctx } = this.p;
      this.path(itemCorners(it, 3 / this.p.scale).map((p) => this.p.screen(p)));
      ctx.strokeStyle = COLORS.sel;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (this.p.sel) {
        const h = this.p.rotHandle(it);
        const front = this.p.screen({ x: it.x, y: it.y });
        const hp = this.p.screen(h);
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
    const g = this.p.dimGeom(d);
    const { ctx } = this.p;
    const sgn = d.offset >= 0 ? 1 : -1;
    const gap = 0.05 * sgn;
    const over = 0.12 * sgn;
    const s = (p: Pt) => this.p.screen(p);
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
      const hit = this.p.placed.some((q) => q.x0 < box.x1 && box.x0 < q.x1 && q.y0 < box.y1 && box.y0 < q.y1);
      if (!hit || k === lifts.length - 1) {
        if (!ghost) this.p.placed.push(box);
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
    const { ctx } = this.p;
    const a = this.p.screen(sec.a);
    const b = this.p.screen(sec.b);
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
    if (selected && this.p.sel) {
      this.dot(sec.a, 5, '#fff', COLORS.sel);
      this.dot(sec.b, 5, '#fff', COLORS.sel);
    }
  }

  /** Repère photo numéroté, avec le cône de prise de vue. */
  private drawPhoto(ph: Photo, num: number): void {
    const { ctx } = this.p;
    const c = this.p.screen(ph.p);
    const selected = this.p.isSelected('photo', ph.id);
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
    if (selected && this.p.sel) {
      const h = this.p.photoHandle(ph);
      const hp = this.p.screen(h);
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
    const f = this.p.focus;
    if (!f) return;
    const { ctx } = this.p;
    const a = this.p.screen(f.a);
    const b = this.p.screen(f.b);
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
    const level = this.p.store.level;
    const used = new Set([...level.walls.map(statusOf), ...level.items.map(statusOf)]);
    if (used.size <= 1 && !used.has('demolish') && !used.has('new')) return;
    const { ctx } = this.p;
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
    const { ctx } = this.p;
    const cx = W - 34;
    const cy = 34;
    const r = 18;
    const a = (this.p.store.doc.settings.north * Math.PI) / 180;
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
    const { ctx } = this.p;
    const lines = (step: number, color: string) => {
      const px = step * this.p.scale;
      if (px < 8) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = ((this.p.ox % px) + px) % px; x < W; x += px) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, H);
      }
      for (let y = ((this.p.oy % px) + px) % px; y < H; y += px) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
      }
      ctx.stroke();
    };
    const minor = this.p.gridStep && this.p.gridStep < 1 ? this.p.gridStep : 0.1;
    lines(minor, COLORS.gridMinor);
    lines(1, COLORS.gridMajor);
  }

  /** Contour de l'élément sous la souris (outil Sélection), pour voir ce qu'un clic va saisir. */
  private drawHover(): void {
    const h = this.p.hover;
    if (!h || this.p.tool !== 'select' || this.p.isSelected(h.kind, h.id)) return;
    const { ctx, store } = this.p;
    ctx.save();
    ctx.strokeStyle = COLORS.hover;
    ctx.fillStyle = COLORS.hoverFill;
    ctx.lineWidth = 2;
    if (h.kind === 'wall') {
      const w = store.wall(h.id);
      if (w) {
        this.path(this.wallPoly(w));
        ctx.stroke();
      }
    } else if (h.kind === 'opening') {
      const o = store.opening(h.id);
      const w = o && store.wall(o.wallId);
      if (o && w) {
        this.path(this.openingRect(o, w, 0.02, w.thickness + 0.04));
        ctx.stroke();
      }
    } else if (h.kind === 'item') {
      const it = store.item(h.id);
      if (it) {
        this.path(itemCorners(it, 3 / this.p.scale).map((p) => this.p.screen(p)));
        ctx.stroke();
      }
    } else if (h.kind === 'room') {
      const r = roomsOf(store).find((x) => x.id === h.id);
      if (r) {
        this.path(r.inner.map((p) => this.p.screen(p)));
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private wallPoly(w: Wall): Pt[] {
    return wallPolygon(this.p.store.level, w).map((p) => this.p.screen(p));
  }

  private path(pts: Pt[]): void {
    this.p.ctx.beginPath();
    pts.forEach((p, i) => (i ? this.p.ctx.lineTo(p.x, p.y) : this.p.ctx.moveTo(p.x, p.y)));
    this.p.ctx.closePath();
  }

  private drawWall(w: Wall, selected: boolean): void {
    const { ctx } = this.p;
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
    ].map((p) => this.p.screen(p));
  }

  private drawOpening(o: Opening): void {
    const w = this.p.store.wall(o.wallId);
    if (!w) return;
    const { ctx } = this.p;
    const selected = this.p.isSelected('opening', o.id);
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
      const hinge = this.p.screen({ x: w.a.x + d.x * (o.pos - o.width / 2), y: w.a.y + d.y * (o.pos - o.width / 2) });
      const tip = this.p.screen({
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
      ctx.arc(hinge.x, hinge.y, o.width * this.p.scale, a0, a0 + Math.PI / 2, false);
      ctx.stroke();
    }
  }

  private drawDimension(w: Wall): void {
    const a = this.p.screen(w.a);
    const b = this.p.screen(w.b);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 40) return;
    const { ctx } = this.p;
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    let off = (w.thickness * this.p.scale) / 2 + 12;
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
    const s = this.p.screen(p);
    const { ctx } = this.p;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawTools(): void {
    const { ctx } = this.p;
    // guides d'alignement
    if (this.p.guides.length) {
      ctx.save();
      ctx.strokeStyle = COLORS.guide;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      for (const [a, b] of this.p.guides) {
        const p = this.p.screen(a);
        const q = this.p.screen(b);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.p.tool === 'wall' && this.p.cursor) {
      this.dot(this.p.cursor, 4, COLORS.sel, '#fff');
      if (this.p.start) {
        const typedLen = this.p.typedLength();
        let end = this.p.cursor;
        if (typedLen) {
          const dx = end.x - this.p.start.x;
          const dy = end.y - this.p.start.y;
          const l = Math.hypot(dx, dy) || 1;
          end = { x: this.p.start.x + (dx / l) * typedLen, y: this.p.start.y + (dy / l) * typedLen };
        }
        const a = this.p.screen(this.p.start);
        const b = this.p.screen(end);
        ctx.strokeStyle = COLORS.preview;
        ctx.lineWidth = DEFAULTS.thickness * this.p.scale;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const len = Math.hypot(end.x - this.p.start.x, end.y - this.p.start.y);
        const label = this.p.typed ? `${this.p.typed} → ${typedLen.toFixed(2)} m` : `${len.toFixed(2)} m`;
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillStyle = COLORS.sel;
        ctx.textAlign = 'left';
        ctx.fillText(label, b.x + 12, b.y - 12);
      }
    }
    if (this.p.tool === 'dimension' && this.p.cursor) {
      this.dot(this.p.cursor, 4, COLORS.dim, '#fff');
      if (this.p.dimA) {
        const b = this.p.dimB ?? this.p.cursor;
        const off = this.p.dimB ? this.p.offsetFor(this.p.dimA, this.p.dimB, this.p.cursor) : 0;
        if (Math.hypot(b.x - this.p.dimA.x, b.y - this.p.dimA.y) > 1e-3) {
          this.drawManualDim({ id: '', a: this.p.dimA, b, offset: off }, false, true);
        }
      }
    }
    if (this.p.tool === 'section' && this.p.cursor) {
      this.dot(this.p.cursor, 4, COLORS.section, '#fff');
      if (this.p.secA) {
        const b = this.p.secB ?? this.p.cursor;
        if (Math.hypot(b.x - this.p.secA.x, b.y - this.p.secA.y) > 1e-3) {
          // tant que le 2e point n'est pas posé, on regarde « vers le haut » de l'écran par défaut
          const toward = this.p.secB
            ? this.p.cursor
            : { x: (this.p.secA.x + b.x) / 2, y: Math.min(this.p.secA.y, b.y) - 1 };
          const [a, bb] = this.p.sectionEnds(this.p.secA, b, toward);
          this.drawSection({ id: '', name: '', a, b: bb }, false, true);
        }
      }
    }
    if (this.p.tool === 'calibrate' && this.p.cursor) {
      this.dot(this.p.cursor, 4, COLORS.guide, '#fff');
      if (this.p.calA) {
        const a = this.p.screen(this.p.calA);
        const b = this.p.screen(this.p.cursor);
        ctx.strokeStyle = COLORS.guide;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        this.dot(this.p.calA, 4, COLORS.guide, '#fff');
      }
    }
    if (this.p.tool === 'item' && this.p.cursor) {
      const e = catalogEntry(this.p.itemType);
      const pos = this.p.placeItem(this.p.cursor, e.type, e.w, e.d, this.p.previewRot);
      this.drawShapes(symbol(e.type, e.w, e.d), pos, pos.rot, COLORS.sel, 0.75);
    }
    if (this.p.preview && (this.p.tool === 'door' || this.p.tool === 'window')) {
      const { wall, pos } = this.p.preview;
      const d = DEFAULTS[this.p.tool];
      const o: Opening = {
        id: '',
        wallId: wall.id,
        pos,
        width: d.width,
        height: d.height,
        sill: d.sill,
        kind: this.p.tool,
      };
      clampOpening(wall, o);
      this.path(this.openingRect(o, wall, 0, wall.thickness));
      ctx.fillStyle = COLORS.preview;
      ctx.fill();
    }
    if (this.p.drag?.kind === 'marquee') {
      const a = this.p.screen(this.p.drag.start);
      const b = this.p.screen(this.p.drag.end);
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
