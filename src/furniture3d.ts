import * as THREE from 'three';
import { catalogEntry } from './catalog';
import { Item } from './model';
import { modelFor } from './models3d';

const mats = new Map<string, THREE.MeshStandardMaterial>();

/** Matériau partagé par couleur (et options). */
export function mat(
  color: string,
  opts: { opacity?: number; rough?: number; metal?: number; emissive?: string } = {},
): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.opacity ?? 1}|${opts.rough ?? 0.8}|${opts.metal ?? 0}|${opts.emissive ?? ''}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.8,
      metalness: opts.metal ?? 0,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      ...(opts.emissive ? { emissive: new THREE.Color(opts.emissive), emissiveIntensity: 0.9 } : {}),
    });
    mats.set(key, m);
  }
  return m;
}

const DARK = '#2e2f33';
const WOOD = '#a87b50';
const STEEL = '#b9bec4';
const WHITE = '#fbfbfb';
const GLASS = { opacity: 0.25, rough: 0.05 };

/**
 * Construit un objet dans son repère : origine au centre, au sol ;
 * x = largeur, z = profondeur (dos en -z), y = hauteur.
 * `override` remplace tous les matériaux (phase « à démolir »).
 */
export function buildItem(it: Item, override?: THREE.Material): THREE.Group {
  // vrai modèle quand il existe et qu'il est chargé ; sinon le modèle dessiné ci-dessous
  const model = modelFor(it, override);
  if (model) return model;
  const g = new THREE.Group();
  const { w, d, h } = it;
  const color = it.color ?? catalogEntry(it.type).color;

  /** boîte posée : (x, z) = centre, y = dessous */
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, m: THREE.Material | string) => {
    if (bw <= 0 || bh <= 0 || bd <= 0) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), override ?? (typeof m === 'string' ? mat(m) : m));
    mesh.position.set(x, y + bh / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  const cyl = (
    r: number,
    ch: number,
    x: number,
    y: number,
    z: number,
    m: THREE.Material | string,
    axis: 'y' | 'z' = 'y',
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, ch, 24),
      override ?? (typeof m === 'string' ? mat(m) : m),
    );
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, axis === 'y' ? y + ch / 2 : y, z);
    mesh.castShadow = true;
    g.add(mesh);
  };
  const legs = (top: number, inset: number, size: number, m: string) => {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) box(size, top, size, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), m);
  };
  const worktop = () => box(w + 0.02, 0.04, d + 0.02, 0, h - 0.04, 0.01, '#5b5650');

  switch (it.type) {
    case 'sofa':
    case 'sofa-2':
    case 'armchair': {
      const arm = Math.min(0.18, w * 0.15);
      const back = Math.min(0.22, d * 0.25);
      box(w, 0.4, d, 0, 0, 0, color);
      box(w, h - 0.4, back, 0, 0.4, -d / 2 + back / 2, color);
      for (const s of [-1, 1]) box(arm, 0.22, d, s * (w / 2 - arm / 2), 0.4, 0, color);
      box(w - 2 * arm - 0.02, 0.1, d - back - 0.02, 0, 0.4, back / 2, mat(color, { rough: 1 }));
      break;
    }
    case 'table':
    case 'dining-table':
    case 'console':
    case 'desk':
    case 'coffee-table':
      box(w, 0.04, d, 0, h - 0.04, 0, color);
      legs(h - 0.04, 0.06, 0.05, it.type === 'desk' ? STEEL : color);
      break;
    case 'round-table':
      cyl(Math.min(w, d) / 2, 0.04, 0, h - 0.04, 0, color);
      cyl(0.05, h - 0.04, 0, 0, 0, color);
      cyl(0.25, 0.03, 0, 0, 0, color);
      break;
    case 'chair':
      box(w, 0.04, d, 0, 0.44, 0, color);
      legs(0.44, 0.03, 0.03, color);
      box(w, h - 0.48, 0.03, 0, 0.48, -d / 2 + 0.015, color);
      break;
    case 'bed-double':
    case 'bed-140':
    case 'bed-king':
    case 'bed-single': {
      box(w, 0.28, d, 0, 0, 0, WOOD);
      box(w - 0.04, 0.22, d - 0.06, 0, 0.28, 0.02, WHITE);
      box(w, 0.95, 0.06, 0, 0, -d / 2 + 0.03, WOOD);
      const n = it.type === 'bed-single' ? 1 : 2;
      const pw = n === 2 ? (w - 0.3) / 2 : w - 0.2;
      for (let i = 0; i < n; i++) box(pw, 0.1, 0.32, -w / 2 + 0.1 + pw / 2 + i * (pw + 0.1), 0.5, -d / 2 + 0.26, WHITE);
      box(w - 0.02, 0.06, d * 0.66, 0, 0.5, d / 2 - d * 0.33 - 0.01, color === '#dfe6ee' ? '#8fa9c4' : color);
      break;
    }
    case 'bookshelf': {
      box(w, h, 0.02, 0, 0, -d / 2 + 0.01, color);
      for (const s of [-1, 1]) box(0.02, h, d, s * (w / 2 - 0.01), 0, 0, color);
      const n = Math.max(2, Math.round(h / 0.38));
      for (let i = 0; i <= n; i++) box(w - 0.04, 0.02, d - 0.02, 0, Math.min(h - 0.02, (h * i) / n), 0.01, color);
      break;
    }
    case 'wardrobe':
    case 'wardrobe-sliding':
    case 'tall-cabinet':
      box(w, h, d, 0, 0, 0, color);
      box(0.01, h - 0.1, 0.005, 0, 0.05, d / 2 + 0.003, DARK);
      for (const s of [-1, 1]) box(0.02, 0.25, 0.02, s * 0.05, h * 0.5, d / 2 + 0.01, STEEL);
      break;
    case 'dresser':
    case 'sideboard':
    case 'shoe-rack':
    case 'nightstand': {
      box(w, h, d, 0, 0, 0, color);
      const n = it.type === 'dresser' ? 3 : 2;
      for (let i = 1; i < n; i++) box(w - 0.04, 0.008, 0.005, 0, (h * i) / n, d / 2 + 0.003, DARK);
      break;
    }
    case 'tv-unit':
      box(w, h, d, 0, 0, 0, color);
      box(Math.min(w * 0.75, 1.4), Math.min(w * 0.75, 1.4) * 0.58, 0.04, 0, h + 0.05, -d / 4, DARK);
      box(0.25, 0.05, 0.15, 0, h, -d / 4, DARK);
      break;
    case 'base-cabinet':
    case 'island':
      box(w, h - 0.04, d, 0, 0, 0, color);
      worktop();
      break;
    case 'wall-cabinet':
      box(w, h, d, 0, 0, 0, color);
      break;
    case 'sink-double':
    case 'kitchen-sink':
      box(w, h - 0.04, d, 0, 0, 0, color);
      worktop();
      box(Math.min(0.45, w * 0.4), 0.012, d * 0.7, -w / 4, h, 0.02, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      if (it.type === 'sink-double')
        box(Math.min(0.4, w * 0.3), 0.012, d * 0.7, w / 4, h, 0.02, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      cyl(0.015, 0.3, -w / 4, h, -d / 2 + 0.08, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      break;
    case 'cooker':
    case 'cooktop':
      box(w, h - 0.04, d, 0, 0, 0, color);
      worktop();
      box(w - 0.06, 0.01, d - 0.08, 0, h, 0.01, mat('#111214', { rough: 0.15 }));
      if (it.type === 'cooker')
        box(w - 0.12, h * 0.4, 0.01, 0, h * 0.25, d / 2 + 0.005, mat('#111214', { opacity: 0.8, rough: 0.1 }));
      break;
    case 'fridge':
    case 'american-fridge':
    case 'freezer':
    case 'dishwasher':
    case 'dryer':
    case 'washing-machine':
      box(w, h, d, 0, 0, 0, color);
      if (it.type === 'fridge' || it.type === 'american-fridge') {
        box(w - 0.02, 0.006, 0.005, 0, h * 0.62, d / 2 + 0.003, DARK);
        box(0.02, 0.35, 0.03, w / 2 - 0.06, h * 0.68, d / 2 + 0.015, STEEL);
      } else if (it.type === 'washing-machine' || it.type === 'dryer') {
        cyl(Math.min(w, h) * 0.28, 0.02, 0, h * 0.45, d / 2 + 0.01, mat('#9fb6c8', { opacity: 0.7, rough: 0.1 }), 'z');
      } else {
        box(w - 0.04, 0.06, 0.01, 0, h - 0.1, d / 2 + 0.005, DARK);
      }
      break;
    case 'bidet':
    case 'wc':
      box(w * 0.85, 0.38, d - 0.2, 0, 0, 0.1, WHITE);
      box(w * 0.95, 0.04, d - 0.22, 0, 0.38, 0.1, WHITE);
      box(w, 0.42, 0.18, 0, 0.38, -d / 2 + 0.09, WHITE);
      break;
    case 'washbasin':
      box(w, 0.16, d, 0, h - 0.16, 0, WHITE);
      box(w * 0.6, 0.01, d * 0.55, 0, h, 0.02, mat('#d9dee3'));
      box(0.18, h - 0.16, 0.18, 0, 0, -d / 2 + 0.14, WHITE);
      cyl(0.015, 0.18, 0, h, -d / 2 + 0.05, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      break;
    case 'double-vanity':
    case 'vanity':
      box(w, h - 0.15, d, 0, 0, 0, color);
      box(w, 0.15, d, 0, h - 0.15, 0, WHITE);
      box(0.9 * Math.min(w, 0.6), 1.0, 0.02, 0, h + 0.25, -d / 2 + 0.01, mat('#cfe0ea', { rough: 0.05, metal: 0.4 }));
      break;
    case 'walk-in-shower':
    case 'shower':
      box(w, 0.05, d, 0, 0, 0, WHITE);
      box(w, h - 0.05, 0.01, 0, 0.05, d / 2 - 0.005, mat('#cfe3ef', GLASS));
      box(0.01, h - 0.05, d, w / 2 - 0.005, 0.05, 0, mat('#cfe3ef', GLASS));
      cyl(0.1, 0.02, 0, h - 0.05, -d / 2 + 0.2, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      break;
    case 'bathtub': {
      const t = 0.07;
      box(w, 0.1, d, 0, 0, 0, WHITE);
      box(w, h - 0.1, t, 0, 0.1, -d / 2 + t / 2, WHITE);
      box(w, h - 0.1, t, 0, 0.1, d / 2 - t / 2, WHITE);
      for (const s of [-1, 1]) box(t, h - 0.1, d - 2 * t, s * (w / 2 - t / 2), 0.1, 0, WHITE);
      break;
    }
    case 'outlet':
    case 'outlet-32a':
    case 'switch':
    case 'rj45':
      box(0.08, 0.08, 0.012, 0, 0, -d / 2 + 0.006, WHITE);
      if (it.type === 'switch') box(0.04, 0.04, 0.006, 0, 0.02, -d / 2 + 0.015, '#e8e8e8');
      else cyl(0.022, 0.004, 0, 0.04, -d / 2 + 0.014, '#cfcfcf', 'z');
      break;
    case 'light':
      cyl(0.06, 0.03, 0, h - 0.03, 0, WHITE);
      box(0.005, h - 0.13, 0.005, 0, 0.1, 0, DARK);
      {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 16, 12),
          override ?? mat('#fff6d8', { emissive: '#ffe9a8' }),
        );
        bulb.position.set(0, 0.06, 0);
        g.add(bulb);
      }
      break;
    case 'panel':
      box(w, h, d, 0, 0, 0, color);
      box(w - 0.04, 0.006, 0.004, 0, h / 2, d / 2 + 0.002, DARK);
      break;
    case 'radiator': {
      const n = Math.max(3, Math.round(w / 0.08));
      for (let i = 0; i < n; i++) box(w / n - 0.01, h, d * 0.8, -w / 2 + (w / n) * (i + 0.5), 0, 0, color);
      box(w, 0.03, 0.03, 0, h - 0.08, -d / 2 + 0.015, color);
      break;
    }
    case 'water-heater':
      cyl(Math.min(w, d) / 2, h, 0, 0, 0, color);
      break;
    case 'gas-inlet':
    case 'water-inlet':
      cyl(0.015, 0.12, 0, 0, -d / 2 + 0.06, it.type === 'gas-inlet' ? '#e8b923' : '#3b82f6', 'z');
      cyl(0.03, 0.03, 0, 0, -d / 2 + 0.12, mat(STEEL, { metal: 0.6, rough: 0.3 }), 'z');
      break;
    case 'drain':
      cyl(0.05, 0.1, 0, 0, 0, '#6b7280');
      break;
    case 'vmc':
    case 'spot':
    case 'smoke-detector':
      cyl(Math.min(w, d) / 2, h, 0, 0, 0, color);
      break;
    case 'stairs': {
      const n = Math.max(2, Math.round(h / 0.175));
      const rise = h / n;
      const going = d / n;
      // on monte vers le dos (-z), comme la flèche du plan
      for (let i = 0; i < n; i++) box(w, rise * (i + 1), going, 0, 0, d / 2 - going * (i + 0.5), color);
      break;
    }
    case 'sofa-corner': {
      const t = 0.9; // profondeur de l'assise
      const back = 0.22;
      const arm = 0.18;
      box(w, 0.4, t, 0, 0, -d / 2 + t / 2, color);
      box(t, 0.4, d - t, w / 2 - t / 2, 0, -d / 2 + t + (d - t) / 2, color);
      box(w, h - 0.4, back, 0, 0.4, -d / 2 + back / 2, color);
      box(arm, 0.22, d - t, w / 2 - arm / 2, 0.4, -d / 2 + t + (d - t) / 2, color);
      box(arm, 0.22, t - back, -w / 2 + arm / 2, 0.4, -d / 2 + back + (t - back) / 2, color);
      box(w - arm - 0.02, 0.1, t - back - 0.02, arm / 2, 0.4, -d / 2 + back + (t - back) / 2, mat(color, { rough: 1 }));
      box(t - 0.02, 0.1, d - t - 0.02, w / 2 - t / 2, 0.4, -d / 2 + t + (d - t) / 2, mat(color, { rough: 1 }));
      break;
    }
    case 'ottoman':
      cyl(Math.min(w, d) / 2, h, 0, 0, 0, color);
      cyl(Math.min(w, d) / 2 - 0.02, 0.05, 0, h - 0.03, 0, mat(color, { rough: 1 }));
      break;
    case 'stool':
    case 'bar-stool':
      cyl(Math.min(w, d) / 2, 0.04, 0, h - 0.04, 0, color);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) box(0.025, h - 0.04, 0.025, (sx * w) / 2.6, 0, (sz * d) / 2.6, STEEL);
      if (it.type === 'bar-stool') cyl(Math.min(w, d) / 2.6, 0.015, 0, h * 0.35, 0, STEEL);
      break;
    case 'desk-chair':
      cyl(0.04, 0.4, 0, 0, 0, STEEL);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        box(0.3, 0.03, 0.04, Math.cos(a) * 0.15, 0.02, Math.sin(a) * 0.15, DARK);
      }
      box(w * 0.75, 0.08, d * 0.75, 0, 0.42, 0.02, color);
      box(w * 0.7, h - 0.58, 0.06, 0, 0.55, -d / 2 + 0.12, color);
      break;
    case 'crib': {
      const rail = 0.03;
      box(w, 0.05, d, 0, 0.3, 0, WOOD);
      for (const s of [-1, 1]) box(rail, h - 0.3, d, s * (w / 2 - rail / 2), 0.3, 0, color);
      box(w, h - 0.3, rail, 0, 0.3, -d / 2 + rail / 2, color);
      box(w, h - 0.3, rail, 0, 0.3, d / 2 - rail / 2, color);
      for (let i = 1; i < 12; i++) box(0.012, h - 0.35, 0.012, -w / 2 + (w * i) / 12, 0.33, d / 2 - 0.01, color);
      box(w - 0.08, 0.08, d - 0.08, 0, 0.35, 0, WHITE);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) box(0.04, 0.3, 0.04, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), WOOD);
      break;
    }
    case 'dressing-table':
      box(w, 0.04, d, 0, h - 0.04, 0, color);
      legs(h - 0.04, 0.05, 0.04, color);
      box(w * 0.6, 0.7, 0.02, 0, h, -d / 2 + 0.01, mat('#cfe0ea', { rough: 0.05, metal: 0.4 }));
      break;
    case 'range-hood':
      box(w, 0.08, d, 0, 0, 0, color);
      box(w * 0.4, h - 0.08, d * 0.4, 0, 0.08, -d * 0.2, color);
      break;
    case 'microwave':
      box(w, h, d, 0, 0, 0, color);
      box(w * 0.65, h * 0.7, 0.01, -w * 0.1, h * 0.15, d / 2 + 0.005, mat('#111214', { opacity: 0.8, rough: 0.1 }));
      break;
    case 'towel-radiator': {
      const n = Math.max(4, Math.round(h / 0.1));
      for (const sx of [-1, 1]) box(0.03, h, 0.03, sx * (w / 2 - 0.015), 0, -d / 2 + 0.015, color);
      for (let i = 0; i < n; i++) box(w - 0.04, 0.025, 0.03, 0, 0.04 + ((h - 0.1) * i) / (n - 1), -d / 2 + 0.03, color);
      break;
    }
    case 'mirror':
      box(w, h, d, 0, 0, 0, mat('#cfe0ea', { rough: 0.05, metal: 0.5 }));
      break;
    case 'wall-light':
      box(0.1, 0.12, 0.03, 0, 0.04, -d / 2 + 0.015, WHITE);
      {
        const shade = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.075, 0.14, 16),
          override ?? mat('#fff6d8', { emissive: '#ffe9a8', opacity: 0.9 }),
        );
        shade.position.set(0, 0.1, -d / 2 + 0.08);
        g.add(shade);
      }
      break;
    case 'electric-meter':
      box(w, h, d, 0, 0, 0, color);
      box(w * 0.6, h * 0.25, 0.005, 0, h * 0.55, d / 2 + 0.003, mat('#9fb6c8', { opacity: 0.7, rough: 0.1 }));
      box(w * 0.8, 0.02, 0.005, 0, h * 0.25, d / 2 + 0.003, DARK);
      break;
    case 'thermostat':
      box(w, h, d, 0, 0, 0, color);
      box(w * 0.5, h * 0.3, 0.004, 0, h * 0.5, d / 2 + 0.002, '#9fb6c8');
      break;
    case 'boiler':
      box(w, h, d, 0, 0, 0, color);
      box(w * 0.5, h * 0.18, 0.006, 0, h * 0.7, d / 2 + 0.003, '#9fb6c8');
      for (const x of [-0.12, -0.04, 0.04, 0.12])
        cyl(0.012, 0.12, x * (w / 0.4), -0.06, d / 2 - 0.04, mat(STEEL, { metal: 0.6, rough: 0.3 }));
      break;
    case 'wood-stove':
      box(w, h * 0.7, d, 0, 0.1, 0, color);
      box(w * 0.7, 0.1, d * 0.7, 0, 0, 0, DARK);
      box(w * 0.55, h * 0.3, 0.01, 0, 0.3, d / 2 + 0.005, mat('#ff9d3a', { emissive: '#ff7a1a', opacity: 0.8 }));
      cyl(0.075, 0.7, 0, h * 0.8, -d * 0.2, DARK);
      break;
    case 'ac-split':
      box(w, h, d, 0, 0, 0, color);
      box(w - 0.06, 0.02, 0.01, 0, 0.03, d / 2 - 0.005, DARK);
      break;
    case 'water-meter':
      cyl(Math.min(w, d) / 2, 0.06, 0, 0, -d / 2 + 0.05, '#3b82f6', 'z');
      box(0.12, 0.12, 0.04, 0, -0.06, -d / 2 + 0.04, STEEL);
      break;
    case 'round-column':
      cyl(Math.min(w, d) / 2, h, 0, 0, 0, color);
      break;
    case 'fireplace':
      box(w, h, d, 0, 0, 0, color);
      box(w * 0.55, h * 0.45, 0.02, 0, 0.1, d / 2 + 0.005, '#1d1f24');
      box(w + 0.1, 0.04, d + 0.05, 0, h, 0.02, '#a87b50');
      break;
    case 'plant': {
      const r = Math.min(w, d) / 2;
      cyl(r * 0.6, h * 0.25, 0, 0, 0, '#b0653f');
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 16, 12), override ?? mat(color, { rough: 1 }));
      leaves.position.set(0, h * 0.25 + r * 1.1, 0);
      leaves.scale.y = Math.max(0.5, (h - h * 0.25) / (2 * r * 1.1));
      leaves.castShadow = true;
      g.add(leaves);
      break;
    }
    case 'floor-lamp': {
      cyl(Math.min(w, d) / 2.2, 0.03, 0, 0, 0, DARK);
      cyl(0.012, h - 0.3, 0, 0.03, 0, DARK);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, d) / 2.4, Math.min(w, d) / 2, 0.3, 20, 1, true),
        override ?? mat(color, { emissive: '#ffe9a8', opacity: 0.9 }),
      );
      shade.position.set(0, h - 0.15, 0);
      g.add(shade);
      break;
    }
    case 'piano':
      box(w, h * 0.85, d, 0, 0.1, 0, color);
      box(w, 0.1, d - 0.1, 0, 0, 0.02, color);
      box(w - 0.04, 0.04, 0.25, 0, h * 0.4, d / 2 + 0.1, '#f2f0eb');
      break;
    case 'coat-rack':
      cyl(0.02, h, 0, 0, -d / 2 + 0.03, color);
      box(w, 0.03, 0.03, 0, h - 0.15, -d / 2 + 0.03, color);
      for (const sx of [-1, 0, 1]) box(0.03, 0.03, 0.12, sx * (w / 2 - 0.05), h - 0.15, -d / 2 + 0.1, color);
      break;
    default:
      box(w, h, d, 0, 0, 0, color);
  }
  return g;
}
