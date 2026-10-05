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
  'Décoration & divers',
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
  E('sofa', 'Canapé 3 places', 'Séjour', 2.02, 0.81, 0.83, '#6d7a8c', { wall: true }),
  E('armchair', 'Fauteuil', 'Séjour', 1.03, 0.8, 0.86, '#8c6d5a'),
  E('table', 'Table', 'Séjour', 1.35, 0.8, 0.72, '#a87b50'),
  E('round-table', 'Table ronde', 'Séjour', 1.05, 1.05, 0.76, '#a87b50'),
  E('chair', 'Chaise', 'Séjour', 0.51, 0.5, 0.79, '#7b5a3e'),
  E('coffee-table', 'Table basse', 'Séjour', 1.38, 0.64, 0.47, '#a87b50'),
  E('tv-unit', 'Meuble TV', 'Séjour', 1.48, 0.45, 0.51, '#e6e1d8', { wall: true }),
  E('bookshelf', 'Bibliothèque', 'Séjour', 0.65, 0.45, 2, '#cfc4b3', { wall: true }),
  E('desk', 'Bureau', 'Séjour', 1.52, 0.6, 0.76, '#e6e1d8', { wall: true }),
  E('sofa-2', 'Canapé 2 places', 'Séjour', 1.68, 0.88, 0.84, '#6d7a8c', { wall: true }),
  E('sofa-corner', "Canapé d'angle", 'Séjour', 3.33, 2.08, 0.96, '#6d7a8c', { wall: true }),
  E('ottoman', 'Pouf', 'Séjour', 0.66, 0.65, 0.4, '#8c6d5a'),
  E('dining-table', 'Table 6 personnes', 'Séjour', 1.8, 0.99, 0.76, '#a87b50'),
  E('sideboard', 'Buffet', 'Séjour', 1.8, 0.39, 0.76, '#cfc4b3', { wall: true }),
  E('console', 'Console', 'Séjour', 1.2, 0.41, 0.74, '#a87b50', { wall: true }),
  E('shoe-rack', 'Meuble à chaussures', 'Séjour', 0.75, 0.25, 1.28, '#e6e1d8', { wall: true }),
  E('stool', 'Tabouret', 'Séjour', 0.35, 0.35, 0.45, '#a87b50'),
  E('bar-stool', 'Tabouret de bar', 'Séjour', 0.55, 0.52, 0.81, '#3b3f46'),
  E('desk-chair', 'Chaise de bureau', 'Séjour', 0.71, 0.69, 0.83, '#3b3f46'),

  E('bed-double', 'Lit double 160', 'Chambre', 1.7, 2.22, 1.17, '#dfe6ee', { wall: true }),
  E('bed-single', 'Lit simple 90', 'Chambre', 0.97, 2.22, 1.17, '#dfe6ee', { wall: true }),
  E('wardrobe', 'Armoire', 'Chambre', 0.99, 0.58, 1.81, '#e6e1d8', { wall: true }),
  E('dresser', 'Commode', 'Chambre', 1.52, 0.51, 0.89, '#cfc4b3', { wall: true }),
  E('nightstand', 'Chevet', 'Chambre', 0.56, 0.44, 0.58, '#cfc4b3', { wall: true }),
  E('bed-140', 'Lit double 140', 'Chambre', 1.47, 2.22, 1.17, '#dfe6ee', { wall: true }),
  E('bed-king', 'Lit double 180', 'Chambre', 1.9, 2.22, 1.17, '#dfe6ee', { wall: true }),
  E('crib', 'Lit bébé', 'Chambre', 0.7, 1.3, 0.9, '#f2f2f0', { wall: true }),
  E('wardrobe-sliding', 'Placard coulissant', 'Chambre', 1.78, 0.63, 1.96, '#e6e1d8', { wall: true }),
  E('dressing-table', 'Coiffeuse', 'Chambre', 1.0, 0.45, 0.75, '#c49a6c', { wall: true }),

  E('base-cabinet', 'Meuble bas', 'Cuisine', 0.6, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('wall-cabinet', 'Meuble haut', 'Cuisine', 0.6, 0.35, 0.7, '#f2f0eb', { wall: true, elev: 1.45 }),
  E('kitchen-sink', 'Évier', 'Cuisine', 1.2, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('cooktop', 'Plaque de cuisson', 'Cuisine', 0.6, 0.6, 0.9, '#f2f0eb', { wall: true }),
  E('fridge', 'Réfrigérateur', 'Cuisine', 0.6, 0.65, 1.85, '#f2f2f0', { wall: true }),
  E('dishwasher', 'Lave-vaisselle', 'Cuisine', 0.6, 0.6, 0.85, '#e9ecef', { wall: true }),
  E('island', 'Îlot central', 'Cuisine', 1.8, 0.9, 0.9, '#f2f0eb'),
  E('tall-cabinet', 'Colonne', 'Cuisine', 0.6, 0.6, 2.1, '#f2f0eb', { wall: true }),
  E('cooker', 'Cuisinière', 'Cuisine', 0.6, 0.6, 0.9, '#e9ecef', { wall: true }),
  E('range-hood', 'Hotte', 'Cuisine', 0.6, 0.5, 0.3, '#d7dade', { wall: true, elev: 1.7 }),
  E('microwave', 'Micro-ondes', 'Cuisine', 0.5, 0.4, 0.3, '#2e2f33', { wall: true, elev: 0.9 }),
  E('freezer', 'Congélateur', 'Cuisine', 0.6, 0.65, 0.85, '#f2f2f0', { wall: true }),
  E('american-fridge', 'Réfrigérateur américain', 'Cuisine', 0.9, 0.7, 1.8, '#c9ced4', { wall: true }),
  E('sink-double', 'Évier 2 bacs', 'Cuisine', 1.4, 0.6, 0.9, '#f2f0eb', { wall: true }),

  E('wc', 'WC', 'Salle de bain', 0.4, 0.65, 0.8, '#ffffff', { wall: true }),
  E('washbasin', 'Lavabo', 'Salle de bain', 0.6, 0.45, 0.85, '#ffffff', { wall: true }),
  E('vanity', 'Meuble vasque', 'Salle de bain', 1.0, 0.5, 0.85, '#c49a6c', { wall: true }),
  E('shower', 'Douche', 'Salle de bain', 0.9, 0.9, 2.0, '#ffffff', { wall: true }),
  E('bathtub', 'Baignoire', 'Salle de bain', 1.7, 0.75, 0.55, '#ffffff', { wall: true }),
  E('washing-machine', 'Lave-linge', 'Salle de bain', 0.6, 0.6, 0.85, '#f2f2f0', { wall: true }),
  E('dryer', 'Sèche-linge', 'Salle de bain', 0.6, 0.6, 0.85, '#f2f2f0', { wall: true }),
  E('bidet', 'Bidet', 'Salle de bain', 0.38, 0.6, 0.4, '#ffffff', { wall: true }),
  E('double-vanity', 'Double vasque', 'Salle de bain', 1.4, 0.5, 0.85, '#c49a6c', { wall: true }),
  E('walk-in-shower', "Douche à l'italienne", 'Salle de bain', 1.2, 0.9, 2.0, '#ffffff', { wall: true }),
  E('towel-radiator', 'Sèche-serviettes', 'Salle de bain', 0.5, 0.1, 1.5, '#1f2023', { wall: true, elev: 0.3 }),
  E('mirror', 'Miroir', 'Salle de bain', 0.72, 0.04, 1.07, '#cfe0ea', { wall: true, elev: 1.1 }),

  E('outlet', 'Prise de courant', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 0.3 }),
  E('switch', 'Interrupteur', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 1.1 }),
  E('rj45', 'Prise RJ45 / TV', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 0.3 }),
  E('light', 'Point lumineux', 'Électricité', 0.35, 0.35, 0.18, '#fff6d8', { ceiling: true }),
  E('panel', 'Tableau électrique', 'Électricité', 0.6, 0.15, 0.8, '#f2f2f0', { wall: true, elev: 1.0 }),
  E('outlet-32a', 'Prise 32 A (cuisson)', 'Électricité', 0.25, 0.12, 0.08, '#ffffff', { wall: true, elev: 0.3 }),
  E('wall-light', 'Applique', 'Électricité', 0.17, 0.21, 0.3, '#fff6d8', { wall: true, elev: 1.8 }),
  E('spot', 'Spot encastré', 'Électricité', 0.1, 0.1, 0.05, '#fff6d8', { ceiling: true }),
  E('smoke-detector', 'Détecteur de fumée', 'Électricité', 0.12, 0.12, 0.04, '#ffffff', { ceiling: true }),
  E('thermostat', 'Thermostat', 'Électricité', 0.1, 0.03, 0.1, '#ffffff', { wall: true, elev: 1.5 }),
  E('electric-meter', 'Compteur électrique', 'Électricité', 0.35, 0.15, 0.7, '#d7dade', { wall: true, elev: 0.9 }),

  E('radiator', 'Radiateur', 'Chauffage & plomberie', 1.0, 0.1, 0.6, '#f2f2f0', { wall: true, elev: 0.15 }),
  E('water-heater', 'Chauffe-eau', 'Chauffage & plomberie', 0.6, 0.6, 1.5, '#f2f2f0', { wall: true }),
  E('water-inlet', "Arrivée d'eau", 'Chauffage & plomberie', 0.2, 0.2, 0.1, '#3b82f6', { wall: true, elev: 0.5 }),
  E('drain', 'Évacuation', 'Chauffage & plomberie', 0.2, 0.2, 0.1, '#6b7280', { wall: true }),
  E('vmc', 'Bouche VMC', 'Chauffage & plomberie', 0.25, 0.25, 0.05, '#f4f4f4', { ceiling: true }),
  E('boiler', 'Chaudière murale', 'Chauffage & plomberie', 0.4, 0.35, 0.75, '#f2f2f0', { wall: true, elev: 1.0 }),
  E('wood-stove', 'Poêle à bois', 'Chauffage & plomberie', 0.5, 0.5, 1.0, '#2e2f33'),
  E('ac-split', 'Climatisation (split)', 'Chauffage & plomberie', 0.9, 0.22, 0.3, '#f4f4f4', { wall: true, elev: 2.0 }),
  E('vmc-unit', 'Caisson VMC', 'Chauffage & plomberie', 0.5, 0.5, 0.3, '#d7dade', { wall: true, elev: 2.0 }),
  E('water-meter', "Compteur d'eau", 'Chauffage & plomberie', 0.2, 0.15, 0.15, '#3b82f6', { wall: true, elev: 0.5 }),
  E('gas-inlet', 'Arrivée de gaz', 'Chauffage & plomberie', 0.15, 0.15, 0.1, '#e8b923', { wall: true, elev: 0.5 }),

  E('stairs', 'Escalier droit', 'Structure', 0.9, 3.4, 2.7, '#c49a6c'),
  E('column', 'Poteau', 'Structure', 0.3, 0.3, 2.5, '#c9c4bb'),
  E('round-column', 'Poteau rond', 'Structure', 0.3, 0.3, 2.5, '#c9c4bb'),
  E('beam', 'Poutre', 'Structure', 3.0, 0.2, 0.3, '#b08a62', { ceiling: true }),
  E('duct', 'Gaine technique', 'Structure', 0.4, 0.4, 2.5, '#c9c4bb', { wall: true }),
  E('platform', 'Estrade / marche', 'Structure', 2.0, 1.0, 0.2, '#b08a62'),
  E('fireplace', 'Cheminée', 'Structure', 1.2, 0.4, 1.1, '#c9c4bb', { wall: true }),

  E('rug', 'Tapis', 'Décoration & divers', 2.44, 1.52, 0.015, '#b9a48a'),
  E('plant', 'Plante', 'Décoration & divers', 0.5, 0.5, 1.3, '#4f8a4b'),
  E('floor-lamp', 'Lampadaire', 'Décoration & divers', 0.67, 0.52, 1.62, '#e6dcc3'),
  E('tv', 'Télévision murale', 'Décoration & divers', 1.2, 0.06, 0.7, '#1d1f24', { wall: true, elev: 1.0 }),
  E('shelf', 'Étagère murale', 'Décoration & divers', 1.0, 0.25, 0.03, '#c49a6c', { wall: true, elev: 1.6 }),
  E('piano', 'Piano droit', 'Décoration & divers', 1.5, 0.65, 1.2, '#0f1012', { wall: true }),
  E('coat-rack', 'Portemanteau', 'Décoration & divers', 0.57, 0.07, 0.12, '#a87b50', { wall: true, elev: 1.6 }),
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
    case 'sofa-2':
    case 'armchair': {
      const arm = Math.min(0.18, w * 0.15);
      const back = Math.min(0.22, d * 0.25);
      const s: Shape[] = [
        box,
        rect(-hw, -hd, hw, -hd + back),
        rect(-hw, -hd, -hw + arm, hd),
        rect(hw - arm, -hd, hw, hd),
      ];
      const seats = type === 'sofa' ? 3 : type === 'sofa-2' ? 2 : 1;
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
    case 'bed-140':
    case 'bed-king':
    case 'bed-single': {
      const s: Shape[] = [box];
      const n = type === 'bed-single' ? 1 : 2;
      const pw = n === 2 ? (w - 0.3) / 2 : w - 0.2;
      for (let i = 0; i < n; i++) {
        const x0 = -hw + 0.1 + i * (pw + 0.1);
        s.push(rect(x0, -hd + 0.08, x0 + pw, -hd + 0.38));
      }
      s.push(line(-hw, -hd + 0.5, hw, -hd + 0.5), line(-hw, -hd + 0.5, -hw + 0.35, -hd + 0.85));
      return s;
    }
    case 'wardrobe':
    case 'tall-cabinet':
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
    case 'cooker':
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
    case 'american-fridge':
      return [box, label('RF', w, d)];
    case 'freezer':
      return [box, label('CG', w, d)];
    case 'dishwasher':
      return [box, label('LV', w, d)];
    case 'dryer':
    case 'washing-machine':
      return [
        box,
        { t: 'circle', c: { x: 0, y: 0.03 }, r: Math.min(w, d) * 0.3, fill: 'none' },
        label(type === 'dryer' ? 'SL' : 'LL', w, d, 0.03),
      ];
    case 'bidet':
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
    case 'double-vanity': {
      const rx = Math.min(0.25, w * 0.15);
      return [
        box,
        { t: 'poly', pts: ellipse(-w / 4, 0.02, rx, hd * 0.6), fill: 'none' },
        { t: 'poly', pts: ellipse(w / 4, 0.02, rx, hd * 0.6), fill: 'none' },
      ];
    }
    case 'sink-double': {
      const bw = Math.min(0.4, w * 0.3);
      return [
        box,
        rect(-bw - 0.04, -hd + 0.1, -0.04, hd - 0.08, 'none'),
        rect(0.04, -hd + 0.1, bw + 0.04, hd - 0.08, 'none'),
        { t: 'circle', c: { x: 0, y: -hd + 0.06 }, r: 0.025, fill: 'none' },
      ];
    }
    case 'walk-in-shower':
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
    case 'outlet-32a':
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
    case 'wall-light':
    case 'light': {
      const r = Math.min(hw, hd);
      const k = r * 0.7;
      return [{ t: 'circle', c: { x: 0, y: 0 }, r, fill: 'paper' }, line(-k, -k, k, k), line(-k, k, k, -k)];
    }
    case 'panel':
      return [rect(-hw, -hd, hw, hd, 'ink')];
    case 'towel-radiator':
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
    case 'round-column':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'ink' }];
    case 'ottoman':
    case 'stool':
    case 'bar-stool':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }];
    case 'desk-chair':
      return [
        { t: 'circle', c: { x: 0, y: 0.04 }, r: Math.min(hw, hd) * 0.8, fill: 'paper' },
        { t: 'poly', pts: ellipse(0, -hd * 0.55, hw * 0.75, 0.05), fill: 'ink' },
      ];
    case 'sofa-corner': {
      const t = 0.9; // profondeur de l'assise
      const back = 0.22;
      const x1 = hw - t; // début de la méridienne (à droite)
      return [
        {
          t: 'poly',
          pts: [
            { x: -hw, y: -hd },
            { x: hw, y: -hd },
            { x: hw, y: hd },
            { x: x1, y: hd },
            { x: x1, y: -hd + t },
            { x: -hw, y: -hd + t },
          ],
          fill: 'paper',
        },
        line(-hw, -hd + back, hw, -hd + back),
        line(x1, -hd + t, x1, -hd + back),
        line(-hw, -hd + t, -hw, -hd),
        line(0, -hd + back, 0, -hd + t),
        line(x1, -hd + back, x1 + t / 2, -hd + back, x1 + t / 2, hd),
      ];
    }
    case 'crib':
      return [box, rect(-hw + 0.05, -hd + 0.05, hw - 0.05, hd - 0.05, 'none'), line(-hw + 0.05, 0, hw - 0.05, 0)];
    case 'wardrobe-sliding':
      return [box, line(0, -hd, 0, hd), line(-w / 4, -hd, -w / 4, hd), line(w / 4, -hd, w / 4, hd)];
    case 'sideboard':
    case 'shoe-rack':
    case 'console':
    case 'dressing-table':
      return [box, line(0, -hd, 0, hd), line(-hw * 0.8, hd - 0.05, hw * 0.8, hd - 0.05)];
    case 'range-hood':
      return [box, line(-hw, -hd, hw, hd), line(-hw, hd, hw, -hd)];
    case 'microwave':
      return [box, label('MO', w, d)];
    case 'mirror':
      return [rect(-hw, -hd, hw, hd, 'paper'), line(-hw * 0.7, 0, hw * 0.7, 0)];
    case 'spot':
      return [
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' },
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd) * 0.3, fill: 'ink' },
      ];
    case 'smoke-detector':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }, label('D', w, d)];
    case 'thermostat':
      return [box, label('T', w, Math.max(d, 0.2))];
    case 'electric-meter':
      return [box, label('CPT', w, d)];
    case 'boiler':
      return [box, label('CH', w, d)];
    case 'wood-stove':
      return [
        box,
        line(-hw, -hd, hw, hd),
        line(-hw, hd, hw, -hd),
        { t: 'circle', c: { x: 0, y: 0 }, r: hw * 0.3, fill: 'ink' },
      ];
    case 'ac-split':
      return [box, label('CL', w, Math.max(d, 0.2)), line(-hw * 0.8, hd * 0.5, hw * 0.8, hd * 0.5)];
    case 'vmc-unit':
      return [box, label('VMC', w, d)];
    case 'water-meter':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }, label('CE', w, d)];
    case 'gas-inlet':
      return [{ t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' }, label('G', w, d)];
    case 'beam':
      // poutre au-dessus : contour et axe
      return [rect(-hw, -hd, hw, hd, 'none'), line(-hw, 0, hw, 0)];
    case 'duct':
      return [box, line(-hw, -hd, hw, hd), line(-hw, hd, hw, -hd)];
    case 'platform':
      return [box, rect(-hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1, 'none')];
    case 'fireplace':
      return [box, rect(-hw * 0.6, -hd + 0.05, hw * 0.6, hd * 0.4, 'none')];
    case 'rug':
      return [rect(-hw, -hd, hw, hd, 'none'), rect(-hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1, 'none')];
    case 'plant': {
      const r = Math.min(hw, hd);
      return [
        { t: 'circle', c: { x: 0, y: 0 }, r, fill: 'none' },
        { t: 'circle', c: { x: 0, y: 0 }, r: r * 0.55, fill: 'none' },
        { t: 'circle', c: { x: 0, y: 0 }, r: r * 0.15, fill: 'ink' },
      ];
    }
    case 'floor-lamp':
      return [
        { t: 'circle', c: { x: 0, y: 0 }, r: Math.min(hw, hd), fill: 'paper' },
        line(-hw * 0.5, 0, hw * 0.5, 0),
        line(0, -hd * 0.5, 0, hd * 0.5),
      ];
    case 'tv':
      return [box, line(-hw * 0.8, hd * 0.2, hw * 0.8, hd * 0.2)];
    case 'shelf':
      return [box];
    case 'piano':
      return [box, line(-hw, hd - 0.15, hw, hd - 0.15)];
    case 'coat-rack':
      return [box, line(-hw * 0.7, 0, hw * 0.7, 0)];
    case 'tv-unit':
      return [box, line(-hw * 0.8, hd - 0.06, hw * 0.8, hd - 0.06)];
    default:
      return [box];
  }
}
