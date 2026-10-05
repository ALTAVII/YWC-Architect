import { CATALOG, CATEGORIES, Shape, catalogEntry, symbol } from '../catalog';
import { $, esc, fmt, plan } from './ctx';

// Bibliothèque de meubles et équipements.
function paintShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], lw: number): void {
  ctx.lineWidth = lw;
  ctx.strokeStyle = '#2b2f38';
  for (const s of shapes) {
    if (s.t === 'text') continue;
    ctx.beginPath();
    if (s.t === 'circle') ctx.arc(s.c.x, s.c.y, s.r, 0, Math.PI * 2);
    else s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (s.t === 'poly') ctx.closePath();
    const fill = s.t === 'line' ? 'none' : (s.fill ?? 'none');
    if (fill !== 'none') {
      ctx.fillStyle = fill === 'ink' ? '#2b2f38' : '#ffffff';
      ctx.fill();
    }
    ctx.stroke();
  }
}

const thumbs = new Map<string, string>();
function thumb(type: string): string {
  let url = thumbs.get(type);
  if (url) return url;
  const e = catalogEntry(type);
  const c = document.createElement('canvas');
  c.width = c.height = 80;
  const ctx = c.getContext('2d')!;
  const k = 64 / Math.max(e.w, e.d);
  ctx.translate(40, 40);
  ctx.scale(k, k);
  paintShapes(ctx, symbol(e.type, e.w, e.d), 2 / k);
  url = c.toDataURL();
  thumbs.set(type, url);
  return url;
}

export function renderLibrary(): void {
  const q = $<HTMLInputElement>('lib-search').value.trim().toLowerCase();
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lib = $('library');
  lib.replaceChildren();
  for (const cat of CATEGORIES) {
    const entries = CATALOG.filter(
      (e) => e.cat === cat && (!q || norm(e.label).includes(norm(q)) || norm(cat).includes(norm(q))),
    );
    if (!entries.length) continue;
    const h = document.createElement('h4');
    h.textContent = cat;
    const grid = document.createElement('div');
    grid.className = 'lib';
    for (const e of entries) {
      const b = document.createElement('button');
      b.title = `${e.label} — ${fmt(e.w)} × ${fmt(e.d)} m`;
      b.innerHTML = `<img src="${thumb(e.type)}" width="40" height="40" alt="" /><span>${esc(e.label)}</span>`;
      b.classList.toggle('active', plan.tool === 'item' && plan.itemType === e.type);
      b.addEventListener('click', () => plan.setItemType(e.type));
      grid.append(b);
    }
    lib.append(h, grid);
  }
}

export function initLibrary(): void {
  $('lib-search').addEventListener('input', renderLibrary);
}
