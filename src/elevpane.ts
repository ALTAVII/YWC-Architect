import { EShape, ElevDrawing, Fill, Pen } from './elevation';
import { Status } from './model';

const INK = '#2b2f38';
const DIM = '#0d7a5f';
const PHASE_INK: Record<Status, string> = { existing: INK, demolish: '#b8900a', new: '#d9473f' };
const CUT: Record<Status, string> = { existing: '#4a505c', demolish: '#f2c230', new: '#d9473f' };
const FILLS: Record<string, string> = { paper: '#ffffff', glass: '#d6e8f7', ground: '#e8e2d4', ink: INK };
const PEN: Record<Pen, number> = { thin: 0.8, normal: 1.3, thick: 2.4, none: 0 };

const fmt = (n: number) => n.toFixed(2).replace('.', ',');

function fillColor(fill: Fill, phase?: Status): string | null {
  if (fill === 'none') return null;
  if (fill === 'cut') return CUT[phase ?? 'existing'];
  return FILLS[fill] ?? fill;
}

/**
 * Dessine une coupe / élévation : écran = (ox + s·k, oy − z·k).
 * pt = pixels par point typographique (taille des textes indépendante du zoom).
 */
export function paintElevation(
  ctx: CanvasRenderingContext2D,
  d: ElevDrawing,
  k: number,
  ox: number,
  oy: number,
  pt = 1.4,
): void {
  const X = (s: number) => ox + s * k;
  const Y = (z: number) => oy - z * k;
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const stroke = (pen: Pen | undefined, phase: Status | undefined, dash: boolean | undefined) => {
    const w = PEN[pen ?? 'normal'];
    if (!w) return;
    ctx.strokeStyle = PHASE_INK[phase ?? 'existing'];
    ctx.lineWidth = w;
    ctx.setLineDash(dash ? [5, 3] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  for (const sh of d.shapes) {
    if (sh.t === 'poly' || sh.t === 'line') {
      ctx.beginPath();
      sh.pts.forEach(([s, z], i) => (i ? ctx.lineTo(X(s), Y(z)) : ctx.moveTo(X(s), Y(z))));
      if (sh.t === 'poly') {
        ctx.closePath();
        const c = fillColor(sh.fill, sh.phase);
        if (c) {
          ctx.fillStyle = c;
          ctx.fill();
        }
        if (sh.fill === 'cut' && sh.phase === 'demolish') {
          hatch(
            ctx,
            sh.pts.map(([s, z]) => [X(s), Y(z)]),
          );
          // les hachures ont remplacé le chemin : on retrace le contour
          ctx.beginPath();
          sh.pts.forEach(([s, z], i) => (i ? ctx.lineTo(X(s), Y(z)) : ctx.moveTo(X(s), Y(z))));
          ctx.closePath();
        }
        // le poché est cerné d'un trait fort
        stroke(
          sh.fill === 'cut' && sh.pen !== 'none' ? 'thick' : sh.pen,
          sh.fill === 'cut' ? 'existing' : sh.phase,
          sh.dash,
        );
      } else stroke(sh.pen, sh.phase, sh.dash);
    } else if (sh.t === 'circle') {
      ctx.beginPath();
      ctx.arc(X(sh.c[0]), Y(sh.c[1]), Math.max(1.5, sh.r * k), 0, Math.PI * 2);
      const c = fillColor(sh.fill, sh.phase);
      if (c) {
        ctx.fillStyle = c === INK ? PHASE_INK[sh.phase ?? 'existing'] : c;
        ctx.fill();
      }
      stroke(sh.pen, sh.phase, sh.dash);
    } else if (sh.t === 'text') {
      const px = sh.size * pt;
      ctx.font = `${sh.bold ? 'bold ' : ''}${px}px system-ui, sans-serif`;
      ctx.fillStyle = INK;
      ctx.textAlign = sh.align ?? 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sh.s, X(sh.at[0]), Y(sh.at[1]));
    } else if (sh.t === 'level') {
      levelMark(ctx, X(sh.at[0]), Y(sh.at[1]), sh.label, sh.sub, pt);
    } else if (sh.t === 'dim') {
      dimension(ctx, sh, X, Y, pt, placed);
    }
  }
  ctx.restore();
}

/** Hachures du poché « à démolir ». */
function hatch(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  for (let c = x0 - (y1 - y0); c < x1; c += 6) {
    ctx.moveTo(c, y1);
    ctx.lineTo(c + (y1 - y0), y0);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

function levelMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  sub: string | undefined,
  pt: number,
): void {
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(x + 58, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - 5, y - 8);
  ctx.lineTo(x + 5, y - 8);
  ctx.closePath();
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.font = `bold ${7 * pt}px system-ui, sans-serif`;
  ctx.fillText(label, x + 8, y - 2);
  if (sub) {
    ctx.font = `${6 * pt}px system-ui, sans-serif`;
    ctx.fillStyle = '#6b7280';
    ctx.textBaseline = 'top';
    ctx.fillText(sub, x + 8, y + 2);
  }
}

function dimension(
  ctx: CanvasRenderingContext2D,
  sh: Extract<EShape, { t: 'dim' }>,
  X: (s: number) => number,
  Y: (z: number) => number,
  pt: number,
  placed: { x0: number; y0: number; x1: number; y1: number }[],
): void {
  const len = Math.hypot(sh.b[0] - sh.a[0], sh.b[1] - sh.a[1]);
  if (len < 1e-4) return;
  const n = [-(sh.b[1] - sh.a[1]) / len, (sh.b[0] - sh.a[0]) / len];
  const a = { x: X(sh.a[0]), y: Y(sh.a[1]) };
  const b = { x: X(sh.b[0]), y: Y(sh.b[1]) };
  const a2 = { x: X(sh.a[0] + n[0] * sh.off), y: Y(sh.a[1] + n[1] * sh.off) };
  const b2 = { x: X(sh.b[0] + n[0] * sh.off), y: Y(sh.b[1] + n[1] * sh.off) };
  const nl = Math.hypot(a2.x - a.x, a2.y - a.y) || 1;
  const ns = { x: (a2.x - a.x) / nl, y: (a2.y - a.y) / nl };
  ctx.strokeStyle = DIM;
  ctx.fillStyle = DIM;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const [p, q] of [
    [a, a2],
    [b, b2],
  ]) {
    ctx.moveTo(p.x + ns.x * 3, p.y + ns.y * 3);
    ctx.lineTo(q.x + ns.x * 5, q.y + ns.y * 5);
  }
  ctx.moveTo(a2.x, a2.y);
  ctx.lineTo(b2.x, b2.y);
  const L = Math.hypot(b2.x - a2.x, b2.y - a2.y) || 1;
  const ux = (b2.x - a2.x) / L;
  const uy = (b2.y - a2.y) / L;
  for (const p of [a2, b2]) {
    ctx.moveTo(p.x - (ux - uy) * 4, p.y - (uy + ux) * 4);
    ctx.lineTo(p.x + (ux - uy) * 4, p.y + (uy + ux) * 4);
  }
  ctx.stroke();
  // valeur au-dessus de la ligne, écartée si elle chevauche une valeur voisine
  let ang = Math.atan2(b2.y - a2.y, b2.x - a2.x);
  if (ang > Math.PI / 2 + 1e-6 || ang < -Math.PI / 2 - 1e-6) ang += Math.PI;
  const label = fmt(len);
  ctx.font = `${6.5 * pt}px system-ui, sans-serif`;
  const tw = ctx.measureText(label).width + 3;
  const th = 6.5 * pt + 2;
  const mx = (a2.x + b2.x) / 2;
  const my = (a2.y + b2.y) / 2;
  const c = Math.abs(Math.cos(ang));
  const s = Math.abs(Math.sin(ang));
  // au-dessus de la ligne, sinon au-dessous, puis un cran plus loin de chaque côté
  const lifts = [2, -2 - th, 2 + th, -2 - 2 * th];
  let lift = 2;
  for (const [i, l] of lifts.entries()) {
    const cx = mx + Math.sin(ang) * (l + th / 2);
    const cy = my - Math.cos(ang) * (l + th / 2);
    const hw = (c * tw + s * th) / 2;
    const hh = (s * tw + c * th) / 2;
    const box = { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
    if (
      i === lifts.length - 1 ||
      !placed.some((q) => q.x0 < box.x1 && box.x0 < q.x1 && q.y0 < box.y1 && box.y0 < q.y1)
    ) {
      placed.push(box);
      lift = l;
      break;
    }
  }
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(ang);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(label, 0, -lift);
  ctx.restore();
}

/** Volet « Coupes » : affiche une vue, zoom à la molette, déplacement en glissant, double-clic pour recadrer. */
export class ElevPane {
  drawing: ElevDrawing | null = null;
  private ctx: CanvasRenderingContext2D;
  private k = 80;
  private ox = 0;
  private oy = 0;
  private dirty = true;
  /** l'utilisateur a zoomé / déplacé : on ne recadre plus tant que la vue ne change pas */
  private userView = false;
  private drag: { x: number; y: number; ox: number; oy: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, ox: this.ox, oy: this.oy };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.ox = this.drag.ox + e.clientX - this.drag.x;
      this.oy = this.drag.oy + e.clientY - this.drag.y;
      this.userView = true;
      this.invalidate();
    });
    canvas.addEventListener('pointerup', () => (this.drag = null));
    canvas.addEventListener('dblclick', () => {
      this.userView = false;
      this.fit();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    const loop = () => {
      if (this.dirty) {
        this.dirty = false;
        this.draw();
      }
      requestAnimationFrame(loop);
    };
    loop();
  }

  set(d: ElevDrawing | null): void {
    if (d?.key !== this.drawing?.key) this.userView = false;
    this.drawing = d;
    if (!this.userView) this.fit();
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
  }

  /** Cadre le dessin dans la zone (marges pour les textes et la barre du haut). */
  fit(): void {
    const d = this.drawing;
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    if (!d || !W || !H) return;
    const view = fitView(d, W, H, { left: 40, right: 70, top: 64, bottom: 36 });
    this.k = view.k;
    this.ox = view.ox;
    this.oy = view.oy;
    this.invalidate();
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (!this.userView) this.fit();
    this.invalidate();
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const s = (mx - this.ox) / this.k;
    const z = (this.oy - my) / this.k;
    this.k = Math.min(2000, Math.max(5, this.k * Math.exp(-e.deltaY * 0.0015)));
    this.ox = mx - s * this.k;
    this.oy = my + z * this.k;
    this.userView = true;
    this.invalidate();
  }

  private draw(): void {
    const { ctx, canvas } = this;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    if (this.drawing) paintElevation(ctx, this.drawing, this.k, this.ox, this.oy);
  }

  /** Image PNG de la vue entière (cadrée, fond blanc, titre). */
  png(width = 2000): string {
    const d = this.drawing;
    if (!d) return '';
    const b = d.box;
    const ratio = (b.z1 - b.z0 + 1.2) / (b.s1 - b.s0 + 1.6);
    const W = width;
    const H = Math.round(Math.min(width * 1.6, Math.max(width * 0.4, width * ratio)));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    const pt = W / 900;
    const view = fitView(d, W, H, { left: 50 * pt, right: 90 * pt, top: 60 * pt, bottom: 40 * pt });
    paintElevation(ctx, d, view.k, view.ox, view.oy, 1.4 * pt);
    ctx.fillStyle = INK;
    ctx.font = `bold ${16 * pt}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(d.title, 20 * pt, 16 * pt);
    return c.toDataURL('image/png');
  }
}

export function fitView(
  d: ElevDrawing,
  W: number,
  H: number,
  m: { left: number; right: number; top: number; bottom: number },
) {
  const b = d.box;
  const bw = Math.max(0.5, b.s1 - b.s0);
  const bh = Math.max(0.5, b.z1 - b.z0);
  const k = Math.max(5, Math.min((W - m.left - m.right) / bw, (H - m.top - m.bottom) / bh));
  const ox = m.left + (W - m.left - m.right - bw * k) / 2 - b.s0 * k;
  const oy = m.top + (H - m.top - m.bottom - bh * k) / 2 + b.z1 * k;
  return { k, ox, oy };
}
