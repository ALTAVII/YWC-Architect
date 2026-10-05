import { Pt } from './model';

export interface CatalogEntry {
  type: string;
  label: string;
  cat: string;
  /** encombrement par défaut (m) : largeur, profondeur, hauteur */
  w: number;
  d: number;
  h: number;
  /** hauteur de pose (m) au-dessus du sol */
  elev: number;
  /** se plaque contre un mur (dos contre la face du mur) */
  wall?: boolean;
  /** fixé au plafond : la hauteur de pose suit la hauteur du niveau */
  ceiling?: boolean;
  /** couleur principale en 3D */
  color: string;
}

export const CATEGORIES = [
  'Séjour',
  'Chambre',
  'Cuisine',
  'Salle de bain',
  'Électricité',
  'Chauffage & plomberie',
  'Structure',
];

const E = (
  type: string,
  label: string,
  cat: string,
  w: number,
  d: number,
  h: number,
  color: string,
  extra: Partial<CatalogEntry> = {},
): CatalogEntry => ({ type, label, cat, w, d, h, elev: 0, color, ...extra });

export const CATALOG: CatalogEntry[] = [
  E('sofa', 'Canapé 3 places', 'Séjour', 2.1, 0.9, 0.85, '#6d7a8c', { wall: true }),
  E('armchair', 'Fauteuil', 'Séjour', 0.85, 0.85, 0.85, '#8c6d5a'),
  E('table', 'Table', 'Séjour', 1.6, 0.9, 0.75, '#a87b50'),
  E('round-table', 'Table ronde', 'Séjour', 1.1, 1.1, 0.75, '#a87b50'),
  E('chair', 'Chaise', 'Séjour', 0.45, 0.5, 0.9, '#7b5a3e'),
  E('coffee-table', 'Table basse', 'Séjour', 1.1, 0.6, 0.4, '#a87b50'),
  E('tv-unit', 'Meuble TV', 'Séjour', 1.6, 0.45, 0.5, '#e6e1d8', { wall: true }),
  E('bookshelf', 'Bibliothèque', 'Séjour', 1.0, 0.35, 2.0, '#cfc4b3', { wall: true }),
  E('desk', 'Bureau', 'Séjour', 1.4, 0.7, 0.75, '#e6e1d8', { wall: true }),

  E('bed-double', 'Lit double 160', 'Chambre', 1.6, 2.0, 0.55, '#dfe6ee', { wall: true }),
  E('bed-single', 'Lit simple 90', 'Chambre', 0.9, 2.0, 0.55, '#dfe6ee', { wall: true }),
  E('wardrobe', 'Armoire', 'Chambre', 1.2, 0.6, 2.1, '#e6e1d8', { wall: true }),
  E('dresser', 'Commode', 'Chambre', 1.0, 0.5, 0.85, '#cfc4b3', { wall: true }),
  E('nightstand', 'Chevet', 'Chambre', 0.45, 0.4, 0.5, '#cfc4b3', { wall: true }),

  E('base-cabinet', 'Meuble bas', 'Cuisine', 0.6, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('wall-cabinet', 'Meuble haut', 'Cuisine', 0.6, 0.35, 0.7, '#f2f0eb', { wall: true, elev: 1.45 }),
  E('kitchen-sink', 'Évier', 'Cuisine', 1.2, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('cooktop', 'Plaque de cuisson', 'Cuisine', 0.6, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('fridge', 'Réfrigérateur', 'Cuisine', 0.6, 0.65, 1.85, '#e9ecef', { wall: true }),
  E('dishwasher', 'Lave-vaisselle', 'Cuisine', 0.6, 0.6, 0.85, '#e9ecef', { wall: true }),
  E('island', 'Îlot central', 'Cuisine', 1.8, 0.9, 0.9, '#f2f0eb'),

  E('wc', 'WC', 'Salle de bain', 0.4, 0.65, 0.8, '#ffffff', { wall: true }),
  E('washbasin', 'Lavabo', 'Salle de bain', 0.6, 0.45, 0.85, '#ffffff', { wall: true }),
  E('vanity', 'Meuble vasque', 'Salle de bain', 1.0, 0.5, 0.85, '#e6e1d8', { wall: true }),
  E('shower', 'Douche', 'Salle de bain', 0.9, 0.9, 2.0, '#ffffff', { wall: true }),
  E('bathtub', 'Baignoire', 'Salle de bain', 1.7, 0.75, 0.55, '#ffffff', { wall: true }),
  E('washing-machine', 'Lave-linge', 'Salle de bain', 0.6, 0.6, 0.85, '#e9ecef', { wall: true }),

  E('outlet', 'Prise de courant', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 0.3 }),
  E('switch', 'Interrupteur', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 1.1 }),
  E('rj45', 'Prise RJ45 / TV', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 0.3 }),
  E('light', 'Point lumineux', 'Électricité', 0.3, 0.3, 0.12, '#fff6d8', { ceiling: true }),
  E('panel', 'Tableau électrique', 'Électricité', 0.6, 0.15, 0.8, '#d7dade', { wall: true, elev: 1.0 }),

  E('radiator', 'Radiateur', 'Chauffage & plomberie', 1.0, 0.1, 0.6, '#f4f4f4', { wall: true, elev: 0.15 }),
  E('water-heater', 'Chauffe-eau', 'Chauffage & plomberie', 0.6, 0.6, 1.5, '#f4f4f4', { wall: true }),
  E('water-inlet', "Arrivée d'eau", 'Chauffage & plomberie', 0.2, 0.2, 0.1, '#3b82f6', { wall: true, elev: 0.5 }),
  E('drain', 'Évacuation', 'Chauffage & plomberie', 0.2, 0.2, 0.1, '#6b7280', { wall: true }),
  E('vmc', 'Bouche VMC', 'Chauffage & plomberie', 0.25, 0.25, 0.05, '#f4f4f4', { ceiling: true }),

  E('stairs', 'Escalier droit', 'Structure', 0.9, 3.4, 2.7, '#b08a62'),
  E('column', 'Poteau', 'Structure', 0.3, 0.3, 2.5, '#c9c4bb'),
];

export const catalogEntry = (type: string): CatalogEntry => CATALOG.find((c) => c.type === type) ?? CATALOG[0];

// ---------- symboles 2D ----------

/** Formes en coordonnées locales (m), objet centré, +y = face avant (dos en -y). */
export type Shape =
  | { t: 'poly'; pts: Pt[]; fill?: 'paper' | 'ink' | 'none' }
  | { t: 'line'; pts: Pt[] }
  | { t: 'circle'; c: Pt; r: number; fill?: 'paper' | 'ink' | 'none' }
  | { t: 'text'; c: Pt; s: string; size: number };

const rect = (x0: number, y0: number, x1: number, y1: number, fill: 'paper' | 'ink' | 'none' = 'paper'): Shape => ({
  t: 'poly',
  pts: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ],
  fill,
});

const ellipse = (cx: number, cy: number, rx: number, ry: number, from = 0, to = Math.PI * 2, n = 24): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
};

const line = (...xy: number[]): Shape => {
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) pts.push({ x: xy[i], y: xy[i + 1] });
  return { t: 'line', pts };
};

const label = (s: string, w: number, d: number, y = 0): Shape => ({
  t: 'text',
  c: { x: 0, y },
  s,
  size: Math.min(0.2, Math.max(0.07, Math.min(w, d) * 0.35)),
});

export function symbol(type: string, w: number, d: number): Shape[] {
  const hw = w / 2;
  const hd = d / 2;
  const box = rect(-hw, -hd, hw, hd);
  switch (type) {
    case 'sofa':
    case 'armchair': {
      const arm = Math.min(0.18, w * 0.15);
      const back = Math.min(0.22, d * 0.25);
      const s: Shape[] = [
        box,
        rect(-hw, -hd, hw, -hd + back),
        rect(-hw, -hd, -hw + arm, hd),
        rect(hw - arm, -hd, hw, hd),
      ];
      const seats = type === 'sofa' ? 3 : 1;
      for (let i = 1; i < seats; i++) {
        const x = -hw + arm + ((w - 2 * arm) * i) / seats;
        s.push(line(x, -hd + back, x, hd));
      }
      return s;
    }
    case 'round-table':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }];
    case 'chair':
      return [rect(-hw, -hd + 0.08, hw, hd), rect(-hw, -hd, hw, -hd + 0.08)];
    case 'bed-double':
    case 'bed-single': {
      const s: Shape[] = [box];
      const pw = type === 'bed-double' ? (w - 0.3) / 2 : w - 0.2;
      const n = type === 'bed-double' ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x0 = -hw + 0.1 + i * (pw + 0.1);
        s.push(rect(x0, -hd + 0.08, x0 + pw, -hd + 0.38));
      }
      s.push(line(-hw, -hd + 0.5, hw, -hd + 0.5), line(-hw, -hd + 0.5, -hw + 0.35, -hd + 0.85));
      return s;
    }
    case 'wardrobe':
    case 'bookshelf':
      return [box, line(-hw, -hd, hw, hd), line(-hw, hd, hw, -hd)];
    case 'kitchen-sink': {
      const bw = Math.min(0.45, w * 0.4);
      return [
        box,
        rect(-bw - 0.05, -hd + 0.1, -0.05, hd - 0.08, 'none'),
        { t: 'circle', c: { x: -bw / 2 - 0.05, y: 0.02 }, r: 0.025, fill: 'none' },
        line(0.05, -hd + 0.1, hw - 0.08, -hd + 0.1),
      ];
    }
    case 'cooktop': {
      const r = Math.min(w, d) * 0.13;
      const s: Shape[] = [box];
      for (const [cx, cy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        s.push({ t: 'circle', c: { x: (cx * w) / 4.2, y: (cy * d) / 4.2 }, r, fill: 'none' });
      }
      return s;
    }
    case 'fridge':
      return [box, label('RF', w, d)];
    case 'dishwasher':
      return [box, label('LV', w, d)];
    case 'washing-machine':
      return [
        box,
        { t: 'circle', c: { x: 0, y: 0.03 }, r: Math.min(w, d) * 0.3, fill: 'none' },
        label('LL', w, d, 0.03),
      ];
    case 'wc':
      return [
        rect(-hw, -hd, hw, -hd + 0.18),
        { t: 'poly', pts: ellipse(0, -hd + 0.18 + (d - 0.18) / 2, hw * 0.9, (d - 0.18) / 2), fill: 'paper' },
      ];
    case 'washbasin':
      return [
        { t: 'poly', pts: [...ellipse(0, -hd, hw, d, 0, Math.PI, 20)], fill: 'paper' },
        { t: 'poly', pts: ellipse(0, -hd + d * 0.45, hw * 0.6, d * 0.3), fill: 'none' },
      ];
    case 'vanity':
      return [box, { t: 'poly', pts: ellipse(0, 0.02, Math.min(0.25, hw * 0.6), hd * 0.6), fill: 'none' }];
    case 'shower':
      return [
        box,
        line(-hw, -hd, hw, hd),
        line(-hw, hd, hw, -hd),
        { t: 'circle', c: { x: 0, y: 0 }, r: 0.04, fill: 'paper' },
      ];
    case 'bathtub': {
      const m = 0.07;
      return [
        box,
        {
          t: 'poly',
          pts: [
            ...ellipse(-hw + m + (hd - m), 0, hd - m, hd - m, Math.PI / 2, Math.PI * 1.5, 12),
            { x: hw - m, y: -hd + m },
            { x: hw - m, y: hd - m },
          ],
          fill: 'none',
        },
        { t: 'circle', c: { x: hw - m - 0.12, y: 0 }, r: 0.03, fill: 'none' },
      ];
    }
    case 'outlet':
      // demi-cercle tourné vers la pièce, relié au mur
      return [
        line(0, -hd, 0, -hd + d * 0.35),
        { t: 'line', pts: ellipse(0, hd * 0.4, hw * 0.55, d * 0.45, Math.PI, 0, 12) },
        line(-hw * 0.55, hd * 0.4, hw * 0.55, hd * 0.4),
      ];
    case 'switch':
      return [
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd) * 0.8, fill: 'paper' },
        line(0, 0, hw * 0.9, hd * 1.6),
      ];
    case 'rj45':
      return [box, label('RJ', w, d)];
    case 'light': {
      const r = Math.min(hw, hd);
      const k = r * 0.7;
      return [{ t: 'circle', c: { x: 0, y: 0 }, r, fill: 'paper' }, line(-k, -k, k, k), line(-k, k, k, -k)];
    }
    case 'panel':
      return [rect(-hw, -hd, hw, hd, 'ink')];
    case 'radiator': {
      const s: Shape[] = [box];
      const n = Math.max(3, Math.round(w / 0.08));
      for (let i = 1; i < n; i++) {
        const x = -hw + (w * i) / n;
        s.push(line(x, -hd, x, hd));
      }
      return s;
    }
    case 'water-heater':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }, label('CE', w, d)];
    case 'water-inlet':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }, label('EF', w, d)];
    case 'drain':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'ink' }];
    case 'vmc':
      return [
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' },
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd) * 0.5, fill: 'none' },
      ];
    case 'stairs': {
      // marches perpendiculaires à la longueur ; on monte vers le dos (-y)
      const s: Shape[] = [box];
      const n = Math.max(2, Math.round(d / 0.26));
      for (let i = 1; i < n; i++) {
        const y = hd - (d * i) / n;
        s.push(line(-hw, y, hw, y));
      }
      const a = Math.min(0.12, w * 0.15);
      s.push(line(0, hd - 0.1, 0, -hd + 0.15), line(-a, -hd + 0.15 + a, 0, -hd + 0.15, a, -hd + 0.15 + a));
      return s;
    }
    case 'column':
      return [rect(-hw, -hd, hw, hd, 'ink')];
    case 'tv-unit':
      return [box, line(-hw * 0.8, hd - 0.06, hw * 0.8, hd - 0.06)];
    default:
      return [box];
  }
}
