// Meubles et équipements en 3D.
// Le mobilier et la décoration utilisent les modèles ABO (models3d.ts) ; tout le reste est dessiné ici en matières
// réalistes (materials3d.ts) : cuisine équipée, sanitaires, électroménager, équipements techniques, structure.
// Les meubles qui ont un modèle sont aussi dessinés ici, simplement, le temps que leur modèle se charge.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { catalogEntry } from './catalog';
import { PALETTE as P, pbr } from './materials3d';
import { Item } from './model';
import { modelFor } from './models3d';

const mats = new Map<string, THREE.MeshStandardMaterial>();

/** Matériau simple partagé par couleur (murs et sols de la vue 3D). */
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

/** une matière, ou une couleur (finition satinée) */
type M = THREE.Material | string;

/** Petit outil de construction : chaque forme est posée dans le repère de la pièce. */
class Kit {
  constructor(
    readonly g: THREE.Group,
    private override?: THREE.Material,
  ) {}

  private m(x: M): THREE.Material {
    return this.override ?? (typeof x === 'string' ? pbr(x) : x);
  }

  add<T extends THREE.Object3D>(o: T, shadow = true): T {
    o.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.castShadow = shadow;
        c.receiveShadow = true;
      }
    });
    this.g.add(o);
    return o;
  }

  /** boîte aux arêtes adoucies, posée : (x, z) = centre, y = dessous */
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: M, r = 0.004): THREE.Mesh | null {
    if (w <= 0 || h <= 0 || d <= 0) return null;
    const rr = Math.min(r, w / 2, h / 2, d / 2);
    const geo = rr > 0.0008 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, this.m(m));
    mesh.position.set(x, y + h / 2, z);
    return this.add(mesh);
  }

  /** cylindre ; axe vertical (y = dessous) ou horizontal x / z (y = centre) */
  cyl(
    r: number,
    h: number,
    x: number,
    y: number,
    z: number,
    m: M,
    axis: 'x' | 'y' | 'z' = 'y',
    seg = 32,
    rTop = r,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, h, seg), this.m(m));
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, axis === 'y' ? y + h / 2 : y, z);
    return this.add(mesh);
  }

  sphere(r: number, x: number, y: number, z: number, m: M, sx = 1, sy = 1, sz = 1): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), this.m(m));
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    return this.add(mesh);
  }

  /** tore (anneau) : centre (x, y, z), dans le plan perpendiculaire à `axis` */
  ring(
    radius: number,
    tube: number,
    x: number,
    y: number,
    z: number,
    m: M,
    axis: 'y' | 'z' = 'y',
    arc = Math.PI * 2,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 12, 48, arc), this.m(m));
    if (axis === 'y') mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    return this.add(mesh);
  }

  /** barre inclinée entre deux points (pieds, limons, tuyaux) */
  bar(a: THREE.Vector3, b: THREE.Vector3, r: number, m: M): THREE.Mesh {
    const len = a.distanceTo(b);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), this.m(m));
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return this.add(mesh);
  }

  /**
   * Cuve ouverte (vasque, évier, baignoire) : paroi arrondie de largeur `w`, profondeur `d`, hauteur `h`,
   * épaisseur `t`, avec un fond ; posée en (x, y, z).
   */
  tub(w: number, d: number, h: number, t: number, x: number, y: number, z: number, m: M, r = 0.04): void {
    const outer = roundedRect(w, d, Math.min(r + t, w / 2, d / 2));
    outer.holes.push(roundedRect(w - 2 * t, d - 2 * t, Math.max(0.005, Math.min(r, (w - 2 * t) / 2, (d - 2 * t) / 2))));
    const geo = new THREE.ExtrudeGeometry(outer, { depth: h, bevelEnabled: false, curveSegments: 10 });
    geo.rotateX(-Math.PI / 2);
    const wall = new THREE.Mesh(geo, this.m(m));
    wall.position.set(x, y, z);
    this.add(wall);
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(w - t, d - t, r), 10), this.m(m));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(x, y + Math.min(t, h * 0.25), z);
    this.add(floor, false);
  }
}

function roundedRect(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  r = Math.max(0.001, Math.min(r, w / 2, d / 2));
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------- matières courantes ----------

const WORKTOP = () => pbr(P.quartz, 'stone');
const STEEL = () => pbr(P.steel, 'brushed');
const CHROME = () => pbr(P.chrome, 'chrome');
const BLACK_METAL = () => pbr(P.black, 'metal');
const BLACK_GLASS = () => pbr(P.blackGlass, 'blackglass');
const CERAMIC = () => pbr(P.ceramic, 'ceramic');
const GLASS = () => pbr(P.glass, 'glass');
const OAK = () => pbr(P.oak, 'wood');
const GAP = () => pbr('#2a2b2e', 'matte');

// ---------- éléments réutilisés ----------

/** Robinet col de cygne noir mat posé en (x, y, z), bec vers +z. */
function faucet(k: Kit, x: number, y: number, z: number, reach = 0.16, height = 0.3): void {
  const m = BLACK_METAL();
  k.cyl(0.024, 0.04, x, y, z, m);
  k.cyl(0.012, height - 0.06, x, y + 0.04, z, m, 'y', 20);
  const arc = reach / 2;
  const t = k.ring(arc, 0.012, x, y + height - 0.02, z + arc, m, 'z', Math.PI);
  t.rotation.y = Math.PI / 2;
  k.cyl(0.012, 0.06, x, y + height - 0.08, z + reach, m, 'y', 20);
  k.box(0.012, 0.012, 0.05, x + 0.035, y + 0.06, z, m, 0.003);
}

/** Corps de meuble de cuisine sans poignée (gorge noire sous le plan) : plinthe, caisson, façades. */
function kitchenBase(
  k: Kit,
  it: Item,
  front: string,
  opts: { drawers?: number; worktop?: boolean; doors?: number } = {},
): void {
  const { w, d, h } = it;
  const plinth = 0.1;
  const top = opts.worktop === false ? 0 : 0.04;
  const face = pbr(front, 'satin');
  k.box(w - 0.01, plinth, d - 0.07, 0, 0, -0.035, GAP(), 0.002);
  k.box(w, h - plinth - top, d - 0.02, 0, plinth, -0.01, face, 0.002);
  // façades : 3 mm de jeu, gorge de 3,5 cm sous le plan de travail
  const fh = h - plinth - top - 0.04;
  const z = d / 2 - 0.009;
  if (opts.drawers) {
    const n = opts.drawers;
    const dh = (fh - 0.003 * (n - 1)) / n;
    for (let i = 0; i < n; i++) k.box(w - 0.006, dh, 0.018, 0, plinth + 0.002 + i * (dh + 0.003), z, face, 0.002);
  } else {
    const n = opts.doors ?? (w > 0.65 ? 2 : 1);
    const dw = (w - 0.003 * (n + 1)) / n;
    for (let i = 0; i < n; i++)
      k.box(dw, fh, 0.018, -w / 2 + 0.003 + dw / 2 + i * (dw + 0.003), plinth + 0.002, z, face, 0.002);
  }
  k.box(w - 0.004, 0.032, 0.015, 0, plinth + fh + 0.005, d / 2 - 0.03, BLACK_METAL(), 0.002);
  if (top) k.box(w + 0.004, top, d + 0.02, 0, h - top, 0.01, WORKTOP(), 0.003);
}

/** Plaque vitrocéramique / induction noire avec ses zones de cuisson. */
function hob(k: Kit, w: number, d: number, y: number, z = 0): void {
  const pw = Math.min(w - 0.06, 0.58);
  const pd = Math.min(d - 0.08, 0.52);
  k.box(pw, 0.006, pd, 0, y, z, BLACK_GLASS(), 0.003);
  const ring = pbr('#4a4d52', 'matte');
  for (const [sx, sz, r] of [
    [-1, -1, 0.09],
    [1, -1, 0.07],
    [-1, 1, 0.07],
    [1, 1, 0.09],
  ] as const)
    k.ring(r, 0.0025, (sx * pw) / 4.2, y + 0.007, z + (sz * pd) / 4.2, ring);
}

/** Plaque murale d'appareillage électrique (8 × 8 cm) posée contre le mur (dos en -z). */
function plate(k: Kit, it: Item, size = 0.082): number {
  const z = -it.d / 2 + 0.005;
  k.box(size, size, 0.01, 0, 0, z, pbr(P.white, 'plastic'), 0.006);
  return z + 0.005;
}

// ---------- constructeurs ----------

type Build = (k: Kit, it: Item, color: string) => void;

const fabric = (c: string) => pbr(c, 'fabric');

const B: Record<string, Build> = {
  // ----- cuisine -----
  'base-cabinet': (k, it, c) => kitchenBase(k, it, c),
  'wall-cabinet': (k, it, c) => {
    const { w, d, h } = it;
    const face = pbr(c, 'satin');
    k.box(w, h, d - 0.02, 0, 0, -0.01, face, 0.002);
    const n = w > 0.65 ? 2 : 1;
    const dw = (w - 0.003 * (n + 1)) / n;
    // façades décollées du bas : on ouvre par dessous (gorge)
    for (let i = 0; i < n; i++)
      k.box(dw, h - 0.025, 0.018, -w / 2 + 0.003 + dw / 2 + i * (dw + 0.003), 0.022, d / 2 - 0.009, face, 0.002);
    k.box(w - 0.02, 0.006, 0.012, 0, 0.005, d / 2 - 0.03, pbr('#fff4dc', 'light', { emissive: '#ffe8bf' }), 0.002);
  },
  'tall-cabinet': (k, it, c) => {
    const { w, d, h } = it;
    const face = pbr(c, 'satin');
    k.box(w - 0.01, 0.1, d - 0.07, 0, 0, -0.035, GAP(), 0.002);
    k.box(w, h - 0.1, d - 0.02, 0, 0.1, -0.01, face, 0.002);
    const low = (h - 0.1) * 0.55;
    k.box(w - 0.006, low - 0.004, 0.018, 0, 0.102, d / 2 - 0.009, face, 0.002);
    k.box(w - 0.006, h - 0.1 - low - 0.006, 0.018, 0, 0.102 + low, d / 2 - 0.009, face, 0.002);
  },
  island: (k, it, c) => {
    const { w, d, h } = it;
    const face = pbr(c, 'satin');
    const cd = Math.max(0.4, d - 0.3); // côté rangement ; l'autre côté reste libre pour les tabourets
    const cz = d / 2 - cd / 2;
    k.box(w - 0.1, 0.1, cd - 0.06, 0, 0, cz - 0.02, GAP(), 0.002);
    k.box(w - 0.08, h - 0.14, cd - 0.02, 0, 0.1, cz - 0.01, face, 0.002);
    const n = Math.max(2, Math.round((w - 0.08) / 0.6));
    const dw = (w - 0.08 - 0.003 * (n + 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = -(w - 0.08) / 2 + 0.003 + dw / 2 + i * (dw + 0.003);
      k.box(dw, (h - 0.18) / 2 - 0.002, 0.018, x, 0.102, d / 2 - 0.009, face, 0.002);
      k.box(dw, (h - 0.18) / 2 - 0.002, 0.018, x, 0.102 + (h - 0.18) / 2 + 0.001, d / 2 - 0.009, face, 0.002);
    }
    // plan en quartz « en cascade » jusqu'au sol aux deux bouts
    k.box(w, 0.04, d, 0, h - 0.04, 0, WORKTOP(), 0.004);
    for (const s of [-1, 1]) k.box(0.04, h - 0.04, d, s * (w / 2 - 0.02), 0, 0, WORKTOP(), 0.004);
  },
  'kitchen-sink': (k, it, c) => sink(k, it, c, 1),
  'sink-double': (k, it, c) => sink(k, it, c, 2),
  cooktop: (k, it, c) => {
    kitchenBase(k, it, c, { drawers: 2 });
    hob(k, it.w, it.d, it.h, 0.01);
  },
  cooker: (k, it) => {
    const { w, d, h } = it;
    k.box(w, 0.08, d - 0.03, 0, 0, -0.015, GAP(), 0.003);
    k.box(w, h - 0.08, d, 0, 0.08, 0, STEEL(), 0.008);
    // four : porte en verre noir, poignée en barre
    const dh = (h - 0.08) * 0.62;
    k.box(w - 0.03, dh, 0.012, 0, 0.12, d / 2 + 0.002, BLACK_GLASS(), 0.004);
    k.cyl(0.009, w * 0.7, 0, 0.12 + dh - 0.04, d / 2 + 0.04, STEEL(), 'x', 16);
    for (const s of [-1, 1]) k.box(0.014, 0.014, 0.035, s * w * 0.33, 0.12 + dh - 0.047, d / 2 + 0.02, STEEL(), 0.003);
    // bandeau de commande et manettes
    const by = 0.12 + dh + 0.01;
    k.box(w - 0.03, h - by - 0.02, 0.01, 0, by, d / 2 + 0.002, pbr(P.anthracite, 'satin'), 0.003);
    for (let i = 0; i < 4; i++)
      k.cyl(0.018, 0.022, -w * 0.3 + i * w * 0.2, by + (h - by - 0.02) / 2, d / 2 + 0.017, CHROME(), 'z', 24);
    hob(k, w, d, h, -0.01);
  },
  'range-hood': (k, it) => {
    const { w, d, h } = it;
    k.box(w, 0.06, d, 0, 0, 0, STEEL(), 0.006);
    k.box(w - 0.04, 0.006, d - 0.04, 0, -0.004, 0, pbr('#55585d', 'metal'), 0.002);
    k.box(w * 0.36, h - 0.06, d * 0.42, 0, 0.06, -d / 2 + d * 0.21, STEEL(), 0.004);
    k.box(w * 0.3, 0.02, 0.008, 0, 0.02, d / 2 + 0.001, BLACK_GLASS(), 0.002);
  },
  microwave: (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr(P.anthracite, 'satin'), 0.01);
    k.box(w * 0.72, h - 0.04, 0.008, -w * 0.12, 0.02, d / 2 + 0.002, BLACK_GLASS(), 0.004);
    k.box(w * 0.18, h - 0.04, 0.008, w * 0.37, 0.02, d / 2 + 0.002, STEEL(), 0.004);
    k.box(
      w * 0.12,
      0.025,
      0.004,
      w * 0.37,
      h - 0.06,
      d / 2 + 0.007,
      pbr('#0b1b2b', 'light', { emissive: '#3aa0ff' }),
      0.002,
    );
  },
  fridge: (k, it, c) => fridge(k, it, c, 'combi'),
  'american-fridge': (k, it, c) => fridge(k, it, c, 'american'),
  freezer: (k, it, c) => fridge(k, it, c, 'single'),
  dishwasher: (k, it) => {
    const { w, d, h } = it;
    k.box(w - 0.01, 0.1, d - 0.07, 0, 0, -0.035, GAP(), 0.002);
    k.box(w, h - 0.1, d - 0.02, 0, 0.1, -0.01, pbr('#d9dcdf', 'satin'), 0.004);
    k.box(w - 0.006, h - 0.1 - 0.1, 0.018, 0, 0.102, d / 2 - 0.009, STEEL(), 0.003);
    k.box(w - 0.006, 0.09, 0.018, 0, h - 0.095, d / 2 - 0.009, pbr(P.anthracite, 'satin'), 0.003);
    k.cyl(0.008, w * 0.6, 0, h - 0.13, d / 2 + 0.025, STEEL(), 'x', 16);
    k.box(
      0.06,
      0.012,
      0.004,
      w * 0.3,
      h - 0.055,
      d / 2 + 0.001,
      pbr('#0b1b2b', 'light', { emissive: '#3aa0ff' }),
      0.002,
    );
  },

  // ----- salle de bain -----
  wc: (k, it) => wallHungBowl(k, it, false),
  bidet: (k, it) => wallHungBowl(k, it, true),
  washbasin: (k, it) => {
    const { w, d, h } = it;
    const top = h - 0.14;
    // vasque suspendue : plage arrière pour le robinet, cuvette ouverte devant
    k.box(w, 0.14, 0.09, 0, top, -d / 2 + 0.045, CERAMIC(), 0.02);
    k.tub(w, d - 0.08, 0.14, 0.016, 0, top, 0.04, CERAMIC(), 0.07);
    faucet(k, 0, h, -d / 2 + 0.045, 0.12, 0.2);
    // siphon chromé sous la vasque
    k.cyl(0.02, 0.22, 0, top - 0.22, 0, CHROME(), 'y', 20);
    k.cyl(0.03, 0.08, 0, top - 0.3, 0, CHROME(), 'y', 24);
    k.cyl(0.016, d / 2, 0, top - 0.26, -d / 4, CHROME(), 'z', 20);
  },
  vanity: (k, it, c) => vanity(k, it, c, 1),
  'double-vanity': (k, it, c) => vanity(k, it, c, 2),
  shower: (k, it) => shower(k, it, false),
  'walk-in-shower': (k, it) => shower(k, it, true),
  bathtub: (k, it) => {
    const { w, d, h } = it;
    // baignoire encastrée : parois épaisses à angles arrondis, fond, bonde chromée
    k.tub(w, d, h, 0.07, 0, 0, 0, CERAMIC(), 0.14);
    k.cyl(0.022, 0.006, -w / 2 + 0.2, 0.07, 0, CHROME());
    // bec mural et mitigeur côté pieds
    const zx = -w / 2 + 0.12;
    k.cyl(0.012, 0.14, zx, h + 0.12, -d / 2 + 0.07, BLACK_METAL(), 'z', 20);
    k.cyl(0.025, 0.04, zx + 0.18, h + 0.12, -d / 2 + 0.02, BLACK_METAL(), 'z', 24);
  },
  'washing-machine': (k, it, c) => laundry(k, it, c, false),
  dryer: (k, it, c) => laundry(k, it, c, true),
  'towel-radiator': (k, it, c) => {
    const { w, d, h } = it;
    const m = pbr(c, 'metal');
    const z = -d / 2 + 0.05;
    for (const s of [-1, 1]) k.cyl(0.014, h, s * (w / 2 - 0.016), 0, z, m, 'y', 20);
    const n = Math.max(5, Math.round(h / 0.11));
    for (let i = 0; i < n; i++) k.cyl(0.01, w - 0.03, 0, 0.04 + ((h - 0.08) * i) / (n - 1), z, m, 'x', 16);
    for (const s of [-1, 1]) k.cyl(0.008, 0.04, s * (w / 2 - 0.016), h * 0.85, -d / 2 + 0.02, m, 'z', 12);
  },

  // ----- électricité -----
  outlet: (k, it) => {
    const z = plate(k, it);
    k.cyl(0.024, 0.006, 0, 0.041, z, pbr('#e3e4e2', 'plastic'), 'z', 32);
    for (const s of [-1, 1]) k.cyl(0.0025, 0.003, s * 0.0095, 0.041, z + 0.004, pbr('#202020', 'matte'), 'z', 12);
    k.cyl(0.002, 0.004, 0, 0.056, z + 0.004, CHROME(), 'z', 12);
  },
  'outlet-32a': (k, it) => {
    const z = plate(k, it, 0.09);
    k.cyl(0.026, 0.008, 0, 0.045, z, pbr('#e3e4e2', 'plastic'), 'z', 32);
    for (const s of [-1, 1]) k.cyl(0.003, 0.003, s * 0.011, 0.045, z + 0.005, pbr('#202020', 'matte'), 'z', 12);
    k.box(0.022, 0.006, 0.002, 0, 0.012, z, pbr('#c33', 'plastic'), 0.001);
  },
  switch: (k, it) => {
    const z = plate(k, it);
    const rocker = k.box(0.05, 0.05, 0.008, 0, 0.016, z + 0.004, pbr('#f7f7f6', 'plastic'), 0.004);
    if (rocker) rocker.rotation.x = 0.06;
  },
  rj45: (k, it) => {
    const z = plate(k, it);
    k.box(0.03, 0.03, 0.006, 0, 0.026, z, pbr('#e3e4e2', 'plastic'), 0.003);
    k.box(0.016, 0.013, 0.004, 0, 0.034, z + 0.003, pbr('#202020', 'matte'), 0.001);
  },
  panel: (k, it, c) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr(c, 'plastic'), 0.012);
    // rangées de disjoncteurs derrière une porte fumée
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const y = h * (0.2 + (0.62 * r) / (rows - 1));
      k.box(w - 0.08, 0.008, 0.01, 0, y + 0.045, d / 2 - 0.02, pbr('#9aa0a6', 'metal'), 0.002);
      const n = Math.floor((w - 0.1) / 0.0175);
      for (let i = 0; i < n; i++) {
        const x = -(w - 0.1) / 2 + 0.009 + i * 0.0175;
        k.box(0.016, 0.085, 0.03, x, y - 0.04, d / 2 - 0.035, pbr('#f2f2f0', 'plastic'), 0.002);
        k.box(0.006, 0.014, 0.012, x, y + 0.004 - 0.04 + 0.03, d / 2 - 0.012, pbr('#202124', 'plastic'), 0.002);
      }
    }
    k.box(w - 0.03, h - 0.03, 0.006, 0, 0.015, d / 2 + 0.001, pbr(P.blackGlass, 'blackglass', { opacity: 0.3 }), 0.006);
  },
  spot: (k, it) => {
    const { w, d, h } = it;
    const r = Math.min(w, d) / 2;
    k.cyl(r, 0.008, 0, h - 0.008, 0, pbr(P.white, 'satin'), 'y', 40);
    k.cyl(r * 0.7, 0.02, 0, h - 0.028, 0, pbr('#fff7e3', 'light', { emissive: '#fff1cf' }), 'y', 40);
  },
  'smoke-detector': (k, it) => {
    const { w, d, h } = it;
    const r = Math.min(w, d) / 2;
    k.cyl(r, h * 0.6, 0, h * 0.4, 0, pbr(P.white, 'plastic'), 'y', 48, r * 0.92);
    k.cyl(r * 0.8, h * 0.4, 0, 0, 0, pbr(P.white, 'plastic'), 'y', 48, r * 0.92);
    k.sphere(0.004, r * 0.5, 0.004, 0, pbr('#ff3030', 'light', { emissive: '#ff2020' }));
  },
  thermostat: (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr(P.white, 'plastic'), 0.012);
    k.cyl(Math.min(w, h) * 0.3, 0.004, 0, h / 2, d / 2 + 0.001, BLACK_GLASS(), 'z', 40);
    k.box(0.02, 0.008, 0.002, 0, h / 2, d / 2 + 0.004, pbr('#0b1b2b', 'light', { emissive: '#ffb347' }), 0.001);
  },
  'electric-meter': (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr('#eceeef', 'plastic'), 0.012);
    // compteur communicant vert pâle, avec son afficheur
    k.box(w * 0.55, h * 0.36, 0.06, 0, h * 0.55, d / 2 + 0.01, pbr('#cfdca2', 'plastic'), 0.012);
    k.box(w * 0.3, h * 0.07, 0.004, 0, h * 0.73, d / 2 + 0.04, BLACK_GLASS(), 0.002);
    k.box(w * 0.8, 0.08, 0.04, 0, h * 0.15, d / 2, pbr('#f2f2f0', 'plastic'), 0.004);
  },

  // ----- chauffage et plomberie -----
  radiator: (k, it, c) => {
    const { w, d, h } = it;
    const body = pbr(c, 'satin');
    const z = -d / 2 + 0.05;
    k.box(w, h, 0.05, 0, 0, z, body, 0.006);
    const n = Math.max(3, Math.round(h / 0.07));
    for (let i = 1; i < n; i++)
      k.box(w - 0.02, 0.004, 0.004, 0, (h * i) / n, z + 0.026, pbr('#d8d8d6', 'satin'), 0.001);
    k.cyl(0.012, 0.06, w / 2 - 0.05, -0.06, z, CHROME(), 'y', 16);
    k.cyl(0.02, 0.05, w / 2 - 0.05, -0.03, z + 0.04, pbr(P.white, 'plastic'), 'z', 24);
  },
  'water-heater': (k, it, c) => {
    const { w, d, h } = it;
    const r = Math.min(w, d) / 2 - 0.01;
    const body = pbr(c, 'satin');
    k.cyl(r, h - r * 0.5 - 0.06, 0, 0.06, 0, body, 'y', 48);
    k.sphere(r, 0, h - r * 0.5, 0, body, 1, 0.5, 1);
    k.cyl(r * 0.95, 0.06, 0, 0, 0, pbr('#d9dbdc', 'satin'), 'y', 48, r);
    k.box(0.12, 0.1, 0.02, 0, h * 0.35, r - 0.005, pbr('#e8e9ea', 'plastic'), 0.006);
    // ballon posé au sol : arrivée et départ par le haut
    for (const s of [-1, 1]) k.cyl(0.011, 0.25, s * 0.08, h - r * 0.3, 0, pbr('#c27c4e', 'metal'), 'y', 16);
  },
  boiler: (k, it, c) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr(c, 'satin'), 0.02);
    k.box(w * 0.5, h * 0.12, 0.004, 0, h * 0.62, d / 2 + 0.001, BLACK_GLASS(), 0.004);
    k.box(
      w * 0.22,
      h * 0.05,
      0.002,
      0,
      h * 0.655,
      d / 2 + 0.004,
      pbr('#0b1b2b', 'light', { emissive: '#3aa0ff' }),
      0.002,
    );
    for (const x of [-0.12, -0.04, 0.04, 0.12])
      k.cyl(0.011, 0.2, x * (w / 0.4), -0.2, d / 2 - 0.08, pbr('#c27c4e', 'metal'), 'y', 16);
  },
  'wood-stove': (k, it) => {
    const { w, d, h } = it;
    const black = pbr('#1b1c1e', 'metal');
    k.cyl(Math.min(w, d) * 0.3, 0.12, 0, 0, 0, black, 'y', 40);
    k.box(w, h * 0.72, d, 0, 0.12, 0, black, 0.03);
    const gw = w * 0.66;
    const gh = h * 0.42;
    // vitre légèrement fumée devant les flammes
    k.box(gw, gh, 0.01, 0, 0.12 + h * 0.12, d / 2 + 0.006, pbr(P.blackGlass, 'blackglass', { opacity: 0.3 }), 0.006);
    k.box(
      gw * 0.85,
      gh * 0.4,
      0.02,
      0,
      0.12 + h * 0.13,
      d / 2 - 0.004,
      pbr('#ff8a2a', 'light', { emissive: '#ff6a10' }),
      0.01,
    );
    k.cyl(0.075, 0.7, 0, 0.12 + h * 0.72, -d * 0.1, black, 'y', 32);
  },
  'ac-split': (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr(P.white, 'plastic'), 0.05);
    k.box(w - 0.08, 0.025, 0.02, 0, 0.03, d / 2 - 0.012, pbr('#d8dadb', 'plastic'), 0.006);
    k.box(w - 0.1, 0.004, 0.006, 0, h * 0.62, d / 2 - 0.001, pbr('#e3e5e6', 'plastic'), 0.002);
    k.box(
      0.04,
      0.008,
      0.002,
      w / 2 - 0.08,
      h * 0.45,
      d / 2 + 0.001,
      pbr('#0b1b2b', 'light', { emissive: '#3aa0ff' }),
      0.002,
    );
  },
  vmc: (k, it) => {
    const { w, d, h } = it;
    const r = Math.min(w, d) / 2;
    k.cyl(r, 0.012, 0, h - 0.012, 0, pbr(P.white, 'plastic'), 'y', 48);
    k.cyl(r * 0.62, 0.02, 0, h - 0.035, 0, pbr(P.white, 'plastic'), 'y', 48);
    k.ring(r * 0.75, 0.004, 0, h - 0.014, 0, pbr('#cfd2d4', 'plastic'));
  },
  'vmc-unit': (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, d, 0, 0, 0, pbr('#e4e6e8', 'plastic'), 0.02);
    for (const [x, z] of [
      [-w / 4, -d / 4],
      [w / 4, -d / 4],
      [-w / 4, d / 4],
      [w / 4, d / 4],
    ])
      k.cyl(0.04, 0.06, x, h, z, pbr('#c9ccd0', 'brushed'), 'y', 32);
  },
  'water-meter': (k, it) => {
    const { d } = it;
    const z = -d / 2 + 0.05;
    k.cyl(0.011, 0.24, 0, 0.06, z, pbr('#b8894e', 'metal'), 'x', 16);
    k.cyl(0.045, 0.07, 0, 0.06, z, pbr('#2f6fd0', 'plastic'), 'x', 32);
    k.cyl(0.035, 0.03, 0, 0.1, z, pbr('#2f6fd0', 'plastic'), 'y', 32);
    k.cyl(0.03, 0.004, 0, 0.13, z, pbr('#f2f2f0', 'blackglass'), 'y', 32);
  },
  'water-inlet': (k, it) => inlet(k, it, '#2f6fd0'),
  'gas-inlet': (k, it) => inlet(k, it, '#e8b923'),
  drain: (k, it) => {
    const { d } = it;
    k.cyl(0.05, d, 0, 0.05, 0, pbr('#a9adb1', 'plastic'), 'z', 32);
    k.cyl(0.056, 0.03, 0, 0.05, d / 2 - 0.015, pbr('#a9adb1', 'plastic'), 'z', 32);
  },

  // ----- structure -----
  stairs: (k, it, c) => {
    const { w, d, h } = it;
    const n = Math.max(2, Math.round(h / 0.175));
    const rise = h / n;
    const going = d / n;
    const tread = pbr(c, 'wood');
    // marches massives et limons en acier noir ; on monte vers le dos (-z)
    for (let i = 0; i < n; i++)
      k.box(w - 0.04, 0.04, going + 0.02, 0, rise * (i + 1) - 0.04, d / 2 - going * (i + 0.5), tread, 0.004);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.01);
      k.bar(V(x, 0.02, d / 2 - 0.02), V(x, h - 0.02, -d / 2 + 0.02), 0.012, BLACK_METAL());
    }
  },
  column: (k, it) => k.box(it.w, it.h, it.d, 0, 0, 0, pbr(P.concrete, 'matte'), 0.004),
  'round-column': (k, it) => k.cyl(Math.min(it.w, it.d) / 2, it.h, 0, 0, 0, pbr(P.concrete, 'matte'), 'y', 48),
  beam: (k, it) => k.box(it.w, it.h, it.d, 0, 0, 0, pbr(P.oak, 'wood'), 0.006),
  duct: (k, it) => k.box(it.w, it.h, it.d, 0, 0, 0, pbr(P.offWhite, 'matte'), 0.004),
  platform: (k, it) => {
    k.box(it.w - 0.06, Math.max(0.01, it.h - 0.03), it.d - 0.06, 0, 0, -0.01, GAP(), 0.002);
    k.box(it.w, 0.03, it.d, 0, it.h - 0.03, 0, pbr(P.oak, 'wood'), 0.004);
  },
  fireplace: (k, it) => {
    const { w, d, h } = it;
    const plaster = pbr(P.offWhite, 'matte');
    const soot = pbr('#161616', 'matte');
    // habillage autour d'un foyer ouvert : socle, côtés, linteau ; intérieur noirci, bûches et braises
    const ow = w * 0.62;
    const oh = h * 0.42;
    const y0 = h * 0.16;
    const side = (w - ow) / 2;
    k.box(w, y0, d, 0, 0, 0, plaster, 0.006);
    for (const s of [-1, 1]) k.box(side, oh, d, s * (w / 2 - side / 2), y0, 0, plaster, 0.004);
    k.box(w, h - y0 - oh, d, 0, y0 + oh, 0, plaster, 0.006);
    k.box(ow, oh, 0.03, 0, y0, -d / 2 + 0.015, soot, 0.002);
    k.box(ow, 0.01, d - 0.04, 0, y0, 0, soot, 0.002);
    for (const s of [-1, 1]) k.box(0.01, oh, d - 0.04, s * (ow / 2 - 0.005), y0, 0, soot, 0.002);
    for (const s of [-1, 1]) k.cyl(0.04, ow * 0.55, s * 0.04, y0 + 0.05, s * 0.04, pbr('#5a3d27', 'wood'), 'x', 16);
    k.box(ow * 0.6, 0.05, d * 0.4, 0, y0 + 0.01, 0, pbr('#ff8a2a', 'light', { emissive: '#ff6a10' }), 0.02);
    k.box(w + 0.04, 0.04, d + 0.04, 0, h, 0, pbr(P.oak, 'wood'), 0.004);
  },

  // ----- divers -----
  tv: (k, it) => {
    const { w, d, h } = it;
    k.box(w, h, Math.min(d, 0.03), 0, 0, -d / 2 + Math.min(d, 0.03) / 2, pbr('#151618', 'metal'), 0.006);
    k.box(w - 0.012, h - 0.012, 0.004, 0, 0.006, -d / 2 + Math.min(d, 0.03) + 0.001, BLACK_GLASS(), 0.002);
  },
  shelf: (k, it, c) => k.box(it.w, it.h, it.d, 0, 0, 0, pbr(c, 'wood'), 0.004),
  piano: (k, it, c) => {
    const { w, d, h } = it;
    const black = pbr(c, 'lacquer');
    k.box(w, h * 0.92, d * 0.55, 0, 0.08, -d / 2 + d * 0.275, black, 0.01);
    for (const s of [-1, 1]) k.box(0.06, 0.66, d * 0.95, s * (w / 2 - 0.03), 0.0, 0, black, 0.008);
    k.box(w - 0.12, 0.05, d * 0.42, 0, 0.66, d * 0.08, black, 0.004);
    k.box(w - 0.14, 0.022, 0.15, 0, 0.71, d / 2 - 0.12, pbr('#f6f4ee', 'plastic'), 0.002);
    const n = Math.floor((w - 0.14) / 0.0235);
    for (let i = 0; i < n; i++) {
      const pos = i % 7;
      if (pos === 2 || pos === 6) continue;
      k.box(
        0.011,
        0.012,
        0.09,
        -(w - 0.14) / 2 + (i + 1) * 0.0235,
        0.732,
        d / 2 - 0.15,
        pbr('#121212', 'plastic'),
        0.002,
      );
    }
  },
  crib: (k, it, c) => {
    const { w, d, h } = it;
    const frame = pbr(c, 'satin');
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) k.box(0.04, h, 0.04, sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02), frame, 0.008);
    for (const sz of [-1, 1]) {
      k.box(w - 0.08, 0.035, 0.03, 0, h - 0.035, sz * (d / 2 - 0.02), frame, 0.006);
      k.box(w - 0.08, 0.035, 0.03, 0, 0.25, sz * (d / 2 - 0.02), frame, 0.006);
    }
    for (const sx of [-1, 1]) {
      k.box(0.03, 0.035, d - 0.08, sx * (w / 2 - 0.02), h - 0.035, 0, frame, 0.006);
      k.box(0.03, 0.035, d - 0.08, sx * (w / 2 - 0.02), 0.25, 0, frame, 0.006);
      const n = Math.floor((d - 0.1) / 0.075);
      for (let i = 0; i < n; i++)
        k.cyl(0.009, h - 0.32, sx * (w / 2 - 0.02), 0.285, -(d - 0.1) / 2 + 0.037 + i * 0.075, frame, 'y', 12);
    }
    k.box(w - 0.1, 0.1, d - 0.1, 0, 0.27, 0, fabric('#f4f1ea'), 0.03);
  },
  stool: (k, it) => {
    const { w, h } = it;
    const r = Math.min(w, it.d) / 2;
    k.cyl(r, 0.035, 0, h - 0.035, 0, OAK(), 'y', 40);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.bar(
        V(Math.cos(a) * r * 0.55, h - 0.035, Math.sin(a) * r * 0.55),
        V(Math.cos(a) * r * 0.85, 0, Math.sin(a) * r * 0.85),
        0.014,
        OAK(),
      );
    }
  },
  'dressing-table': (k, it, c) => {
    const { w, d, h } = it;
    const top = pbr(c, 'wood');
    k.box(w, 0.03, d, 0, h - 0.03, 0, top, 0.004);
    k.box(w * 0.5, 0.12, d - 0.04, w * 0.2, h - 0.15, 0, top, 0.004);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        k.box(0.025, h - 0.03, 0.025, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), BLACK_METAL(), 0.004);
    k.cyl(0.3, 0.012, 0, h + 0.4, -d / 2 + 0.006, pbr('#cfe0ea', 'chrome'), 'z', 48);
    k.ring(0.3, 0.008, 0, h + 0.4, -d / 2 + 0.012, BLACK_METAL(), 'z');
  },
};

function sink(k: Kit, it: Item, front: string, bowls: number): void {
  const { w, d, h } = it;
  kitchenBase(k, it, front, { worktop: false });
  // plan de travail découpé autour des cuves sous plan
  const bw = Math.min(0.42, (w - 0.2 * (bowls + 1)) / bowls + 0.1);
  const bd = d * 0.62;
  const cz = 0.035;
  const top = WORKTOP();
  const gap = bowls === 1 ? [0] : [-(bw / 2 + 0.03), bw / 2 + 0.03];
  const span = bowls * bw + (bowls - 1) * 0.06;
  const left = -span / 2;
  const right = span / 2;
  // bords du plan : z de -d/2 (mur) à d/2 + 2 cm (débord) ; ouverture de x = left à right, de z0 à z1
  const zf = d / 2 + 0.02;
  const zb = -d / 2;
  const z0 = cz - bd / 2;
  const z1 = cz + bd / 2;
  k.box(left + w / 2, 0.04, zf - zb, (-w / 2 + left) / 2, h - 0.04, (zf + zb) / 2, top, 0.003);
  k.box(w / 2 - right, 0.04, zf - zb, (w / 2 + right) / 2, h - 0.04, (zf + zb) / 2, top, 0.003);
  k.box(span, 0.04, zf - z1, 0, h - 0.04, (zf + z1) / 2, top, 0.002);
  k.box(span, 0.04, z0 - zb, 0, h - 0.04, (z0 + zb) / 2, top, 0.002);
  if (bowls === 2) k.box(0.06, 0.04, bd, 0, h - 0.04, cz, top, 0.002);
  for (const x of gap) k.tub(bw, bd, 0.18, 0.006, x, h - 0.2, cz, STEEL(), 0.03);
  faucet(k, gap[0] + (bowls === 2 ? bw / 2 + 0.03 : 0), h, -d / 2 + 0.07, 0.2, 0.36);
}

function fridge(k: Kit, it: Item, c: string, kind: 'combi' | 'american' | 'single'): void {
  const { w, d, h } = it;
  const body = pbr(c, kind === 'american' ? 'brushed' : 'satin');
  k.box(w, h, d - 0.04, 0, 0, -0.02, body, 0.02);
  const handle = kind === 'american' ? STEEL() : pbr(P.anthracite, 'metal');
  if (kind === 'american') {
    const dw = (w - 0.006) / 2;
    for (const s of [-1, 1]) {
      k.box(dw, h - 0.06, 0.04, s * (dw / 2 + 0.0015), 0.05, d / 2 - 0.02, body, 0.01);
      k.cyl(0.011, h * 0.55, s * 0.035, h * 0.28, d / 2 + 0.04, handle, 'y', 16);
    }
    k.box(0.18, 0.3, 0.006, -dw / 2, h * 0.52, d / 2 + 0.002, BLACK_GLASS(), 0.01);
    return;
  }
  const split = kind === 'combi' ? h * 0.38 : 0;
  if (split) k.box(w - 0.006, split - 0.06, 0.04, 0, 0.05, d / 2 - 0.02, body, 0.012);
  k.box(w - 0.006, h - split - (split ? 0.006 : 0.06), 0.04, 0, split ? split : 0.05, d / 2 - 0.02, body, 0.012);
  const hx = w / 2 - 0.05;
  if (split) k.box(0.015, 0.25, 0.03, hx, split - 0.32, d / 2 + 0.012, handle, 0.006);
  k.box(
    0.015,
    kind === 'single' ? 0.2 : 0.4,
    0.03,
    hx,
    kind === 'single' ? h - 0.3 : split + 0.06,
    d / 2 + 0.012,
    handle,
    0.006,
  );
}

function wallHungBowl(k: Kit, it: Item, bidet: boolean): void {
  const { w, d } = it;
  const bw = Math.min(w, 0.37);
  const bd = Math.min(d, bidet ? 0.53 : 0.55);
  const z0 = -d / 2;
  // cuvette suspendue arrondie, abattant fin, plaque de commande murale
  k.box(bw * 0.7, 0.25, 0.12, 0, 0.2, z0 + 0.06, CERAMIC(), 0.04);
  k.box(bw, 0.22, bd - 0.05, 0, 0.18, z0 + 0.05 + (bd - 0.05) / 2, CERAMIC(), 0.11);
  k.sphere(bw / 2, 0, 0.29, z0 + bd - bw / 2, CERAMIC(), 1, 0.45, 1);
  if (bidet) {
    k.tub(bw - 0.08, bd - 0.18, 0.004, 0.004, 0, 0.402, z0 + bd / 2 + 0.02, pbr('#e8e8e5', 'ceramic'), 0.1);
    faucet(k, 0, 0.4, z0 + 0.11, 0.1, 0.12);
  } else {
    k.box(bw + 0.005, 0.025, bd - 0.07, 0, 0.4, z0 + 0.07 + (bd - 0.07) / 2, pbr(P.ceramic, 'plastic'), 0.06);
    k.box(0.24, 0.16, 0.012, 0, 0.98, z0 + 0.006, pbr(P.black, 'metal'), 0.008);
    for (const s of [-1, 1]) k.box(0.07, 0.11, 0.006, s * 0.04, 1.005, z0 + 0.014, pbr('#2b2c2f', 'metal'), 0.006);
  }
}

function vanity(k: Kit, it: Item, c: string, n: number): void {
  const { w, d, h } = it;
  const wood = pbr(c, 'wood');
  // meuble suspendu à deux tiroirs, sans poignée
  const y0 = 0.3;
  const top = h - 0.02;
  k.box(w, top - y0, d - 0.02, 0, y0, -0.01, wood, 0.004);
  const dh = (top - y0 - 0.006) / 2;
  for (let i = 0; i < 2; i++)
    k.box(w - 0.006, dh - 0.003, 0.018, 0, y0 + 0.002 + i * (dh + 0.003), d / 2 - 0.009, wood, 0.003);
  k.box(w, 0.02, d, 0, top, 0, WORKTOP(), 0.004);
  const bw = Math.min(0.5, (w - 0.1 * (n + 1)) / n);
  const bd = Math.min(d - 0.12, 0.38);
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : (i === 0 ? -1 : 1) * (w / 4);
    k.tub(bw, bd, 0.12, 0.012, x, h, 0.04, CERAMIC(), 0.05);
    faucet(k, x, h, -d / 2 + 0.07, 0.14, 0.24);
  }
}

function shower(k: Kit, it: Item, walkIn: boolean): void {
  const { w, d, h } = it;
  const frame = BLACK_METAL();
  // receveur extra-plat en résine minérale, bonde inox
  k.box(w, walkIn ? 0.02 : 0.035, d, 0, 0, 0, pbr('#ecebe8', 'matte'), 0.01);
  k.box(0.12, 0.004, 0.12, 0, walkIn ? 0.02 : 0.035, d / 2 - 0.15, STEEL(), 0.002);
  const y = walkIn ? 0.02 : 0.035;
  const gh = Math.min(h, 2) - y;
  if (walkIn) {
    // paroi fixe sur la moitié avant, profilé noir et barre de maintien
    const pw = w * 0.6;
    k.box(pw, gh, 0.008, -w / 2 + pw / 2, y, d / 2 - 0.004, GLASS(), 0);
    k.box(pw, 0.02, 0.02, -w / 2 + pw / 2, y, d / 2 - 0.004, frame, 0.003);
    k.box(0.02, gh, 0.02, -w / 2 + pw, y, d / 2 - 0.004, frame, 0.003);
    k.cyl(0.008, d, -w / 2 + pw, y + gh - 0.01, 0, frame, 'z', 12);
  } else {
    for (const [pw, x, z, along] of [
      [w, 0, d / 2 - 0.004, 'x'],
      [d, w / 2 - 0.004, 0, 'z'],
    ] as const) {
      const sx = along === 'x' ? pw : 0.008;
      const sz = along === 'x' ? 0.008 : pw;
      k.box(sx, gh, sz, x, y, z, GLASS(), 0);
      for (const yy of [y, y + gh - 0.02])
        k.box(along === 'x' ? pw : 0.02, 0.02, along === 'x' ? 0.02 : pw, x, yy, z, frame, 0.003);
    }
    k.box(0.02, gh, 0.02, w / 2 - 0.004, y, d / 2 - 0.004, frame, 0.003);
  }
  // colonne de douche noire : barre, pomme de tête ronde, mitigeur et douchette
  const z = -d / 2 + 0.05;
  const x = walkIn ? w / 2 - 0.25 : 0;
  k.cyl(0.011, 1.15, x, 0.95, z, frame, 'y', 16);
  k.cyl(0.011, 0.3, x, 2.08, z + 0.15, frame, 'z', 16);
  k.cyl(0.12, 0.01, x, 2.04, z + 0.3, frame, 'y', 40);
  k.box(0.18, 0.06, 0.06, x, 1.05, z + 0.02, frame, 0.012);
  k.cyl(0.02, 0.22, x + 0.12, 1.2, z + 0.03, frame, 'y', 16);
}

function laundry(k: Kit, it: Item, c: string, dryer: boolean): void {
  const { w, d, h } = it;
  const body = pbr(c, 'satin');
  k.box(w, h, d, 0, 0, 0, body, 0.02);
  // bandeau : bac, afficheur, sélecteur
  k.box(w - 0.02, 0.12, 0.006, 0, h - 0.13, d / 2 + 0.001, pbr('#f4f5f5', 'plastic'), 0.004);
  k.box(0.16, 0.04, 0.004, w * 0.08, h - 0.09, d / 2 + 0.005, BLACK_GLASS(), 0.003);
  k.cyl(0.028, 0.025, w * 0.32, h - 0.07, d / 2 + 0.012, CHROME(), 'z', 32);
  // hublot
  const r = Math.min(w, h) * 0.24;
  const cy = (h - 0.13) * 0.5 + 0.02;
  k.ring(r, 0.022, 0, cy, d / 2 + 0.015, pbr(dryer ? P.white : P.anthracite, 'plastic'), 'z');
  k.cyl(
    r - 0.01,
    0.012,
    0,
    cy,
    d / 2 + 0.008,
    dryer ? pbr('#d7dde2', 'glass', { opacity: 0.6 }) : BLACK_GLASS(),
    'z',
    48,
  );
}

function inlet(k: Kit, it: Item, handle: string): void {
  const { d } = it;
  const z = -d / 2;
  k.cyl(0.012, 0.08, 0, 0.05, z + 0.04, pbr('#c27c4e', 'metal'), 'z', 16);
  k.cyl(0.02, 0.05, 0, 0.05, z + 0.1, CHROME(), 'z', 24);
  k.box(0.07, 0.012, 0.012, 0.03, 0.068, z + 0.1, pbr(handle, 'plastic'), 0.004);
}

// ---------- meubles en attendant leur modèle ----------

const SEAT = '#c9c7c2';

const FALLBACK: Record<string, Build> = {
  sofa: (k, it) => sofa(k, it),
  'sofa-2': (k, it) => sofa(k, it),
  armchair: (k, it) => sofa(k, it),
  'sofa-corner': (k, it) => {
    const { w, d, h } = it;
    const t = Math.min(0.95, d * 0.45);
    k.box(w, h * 0.48, t, 0, 0.1, -d / 2 + t / 2, fabric(SEAT), 0.04);
    k.box(t, h * 0.48, d - t, w / 2 - t / 2, 0.1, -d / 2 + t + (d - t) / 2, fabric(SEAT), 0.04);
    k.box(w, h - 0.1, 0.22, 0, 0.1, -d / 2 + 0.11, fabric(SEAT), 0.05);
  },
  ottoman: (k, it) => {
    k.box(it.w, it.h - 0.1, it.d, 0, 0.1, 0, fabric(SEAT), 0.04);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) k.cyl(0.02, 0.1, sx * (it.w / 2 - 0.06), 0, sz * (it.d / 2 - 0.06), OAK(), 'y', 12);
  },
  chair: (k, it) => {
    const { w, d, h } = it;
    k.box(w, 0.04, d, 0, 0.44, 0, OAK(), 0.006);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) k.box(0.03, 0.44, 0.03, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), OAK(), 0.006);
    k.box(w, h - 0.62, 0.03, 0, 0.6, -d / 2 + 0.02, OAK(), 0.006);
  },
  'desk-chair': (k, it) => {
    const { w, d, h } = it;
    k.cyl(0.03, 0.42, 0, 0.04, 0, CHROME(), 'y', 16);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.bar(V(0, 0.06, 0), V(Math.cos(a) * w * 0.42, 0.03, Math.sin(a) * d * 0.42), 0.014, CHROME());
    }
    k.box(w * 0.8, 0.09, d * 0.75, 0, 0.44, 0.02, pbr('#55585c', 'fabric'), 0.04);
    k.box(w * 0.8, h - 0.56, 0.08, 0, 0.53, -d / 2 + 0.12, pbr('#55585c', 'fabric'), 0.04);
  },
  'bar-stool': (k, it) => {
    const { w, d, h } = it;
    k.box(w * 0.85, 0.03, d * 0.75, 0, h * 0.8, 0, OAK(), 0.01);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        k.bar(V(sx * w * 0.35, h * 0.8, sz * d * 0.3), V(sx * w * 0.45, 0, sz * d * 0.42), 0.008, BLACK_METAL());
  },
  'coffee-table': (k, it) => table(k, it, 0.03, true),
  console: (k, it) => table(k, it, 0.03, false),
  table: (k, it) => table(k, it, 0.035, false),
  'dining-table': (k, it) => table(k, it, 0.04, false),
  desk: (k, it) => table(k, it, 0.03, false),
  'round-table': (k, it) => {
    const r = Math.min(it.w, it.d) / 2;
    k.cyl(r, 0.035, 0, it.h - 0.035, 0, pbr(P.walnut, 'wood'), 'y', 64);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.bar(
        V(Math.cos(a) * r * 0.45, it.h - 0.035, Math.sin(a) * r * 0.45),
        V(Math.cos(a) * r * 0.62, 0, Math.sin(a) * r * 0.62),
        0.02,
        pbr(P.walnut, 'wood'),
      );
    }
  },
  nightstand: (k, it) => storage(k, it, P.walnut, 1),
  dresser: (k, it) => storage(k, it, P.walnut, 3),
  sideboard: (k, it) => storage(k, it, P.oak, 1),
  'tv-unit': (k, it) => storage(k, it, P.oak, 1),
  'shoe-rack': (k, it) => storage(k, it, P.white, 3),
  wardrobe: (k, it) => storage(k, it, P.white, 1),
  'wardrobe-sliding': (k, it) => storage(k, it, P.white, 1),
  bookshelf: (k, it) => {
    const { w, d, h } = it;
    for (const s of [-1, 1]) k.box(0.02, h, 0.02, s * (w / 2 - 0.01), 0, -d / 2 + 0.01, BLACK_METAL(), 0.003);
    for (const s of [-1, 1]) k.box(0.02, h, 0.02, s * (w / 2 - 0.01), 0, d / 2 - 0.01, BLACK_METAL(), 0.003);
    const n = Math.max(2, Math.round(h / 0.4));
    for (let i = 0; i < n; i++) k.box(w - 0.04, 0.025, d - 0.04, 0, 0.1 + ((h - 0.2) * i) / (n - 1), 0, OAK(), 0.004);
  },
  'bed-double': (k, it) => bed(k, it),
  'bed-140': (k, it) => bed(k, it),
  'bed-king': (k, it) => bed(k, it),
  'bed-single': (k, it) => bed(k, it),
  mirror: (k, it) => {
    k.box(it.w, it.h, it.d, 0, 0, 0, BLACK_METAL(), Math.min(it.w, it.h) * 0.2);
    k.box(it.w - 0.03, it.h - 0.03, 0.004, 0, 0.015, it.d / 2, pbr('#dfe6ea', 'chrome'), Math.min(it.w, it.h) * 0.18);
  },
  rug: (k, it) => k.box(it.w, Math.max(0.004, it.h), it.d, 0, 0, 0, fabric('#b8b6b1'), 0.003),
  light: (k, it) => {
    const r = Math.min(it.w, it.d) / 2;
    k.cyl(r, it.h * 0.85, 0, 0, 0, BLACK_METAL(), 'y', 40, r * 0.3);
    k.cyl(r * 0.25, it.h * 0.15, 0, it.h * 0.85, 0, BLACK_METAL(), 'y', 24);
    k.cyl(r * 0.85, 0.004, 0, 0.004, 0, pbr('#fff7e3', 'light', { emissive: '#fff1cf' }), 'y', 32);
  },
  'wall-light': (k, it) => {
    k.box(0.08, 0.12, 0.012, 0, it.h - 0.14, -it.d / 2 + 0.006, BLACK_METAL(), 0.004);
    k.cyl(0.07, 0.14, 0, 0, -it.d / 2 + 0.11, BLACK_METAL(), 'y', 32, 0.03);
  },
  'floor-lamp': (k, it) => {
    const { w, d, h } = it;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.bar(V(0, h - 0.35, 0), V(Math.cos(a) * w * 0.45, 0, Math.sin(a) * d * 0.45), 0.01, BLACK_METAL());
    }
    k.cyl(0.18, 0.28, 0, h - 0.28, 0, pbr('#efe9dd', 'fabric'), 'y', 40, 0.16);
  },
  'coat-rack': (k, it) => {
    k.box(it.w, it.h, 0.02, 0, 0, -it.d / 2 + 0.01, BLACK_METAL(), 0.004);
    for (let i = 0; i < 5; i++)
      k.bar(
        V(-it.w / 2 + 0.06 + i * ((it.w - 0.12) / 4), it.h / 2, -it.d / 2 + 0.02),
        V(-it.w / 2 + 0.06 + i * ((it.w - 0.12) / 4), it.h / 2 + 0.03, it.d / 2),
        0.005,
        CHROME(),
      );
  },
};

function sofa(k: Kit, it: Item): void {
  const { w, d, h } = it;
  const arm = Math.min(0.16, w * 0.12);
  const back = Math.min(0.2, d * 0.25);
  const f = fabric(it.color ?? SEAT);
  k.box(w, 0.3, d, 0, 0.1, 0, f, 0.04);
  k.box(w, h - 0.12, back, 0, 0.1, -d / 2 + back / 2, f, 0.05);
  for (const s of [-1, 1]) k.box(arm, 0.32, d, s * (w / 2 - arm / 2), 0.1, 0, f, 0.04);
  k.box(w - 2 * arm - 0.02, 0.12, d - back - 0.04, 0, 0.4, back / 2, f, 0.05);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) k.cyl(0.015, 0.1, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08), BLACK_METAL(), 'y', 12);
}

function table(k: Kit, it: Item, t: number, low: boolean): void {
  const { w, d, h } = it;
  k.box(w, t, d, 0, h - t, 0, pbr(P.walnut, 'wood'), 0.006);
  const inset = low ? 0.08 : 0.05;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      k.box(0.025, h - t, 0.025, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), BLACK_METAL(), 0.004);
}

function storage(k: Kit, it: Item, c: string, rows: number): void {
  const { w, d, h } = it;
  const body = pbr(c, c === P.white ? 'satin' : 'wood');
  k.box(w, h - 0.08, d, 0, 0.08, 0, body, 0.004);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      k.box(0.03, 0.08, 0.03, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), BLACK_METAL(), 0.004);
  for (let i = 1; i < rows; i++)
    k.box(w - 0.02, 0.003, 0.003, 0, 0.08 + ((h - 0.08) * i) / rows, d / 2 + 0.001, GAP(), 0);
  if (w > 0.7) k.box(0.003, h - 0.1, 0.003, 0, 0.09, d / 2 + 0.001, GAP(), 0);
}

function bed(k: Kit, it: Item): void {
  const { w, d, h } = it;
  const wood = pbr(P.walnut, 'wood');
  k.box(w, 0.3, d - 0.06, 0, 0.05, 0.03, wood, 0.01);
  k.box(w - 0.08, 0.22, d - 0.16, 0, 0.35, 0.06, fabric('#f3f2ef'), 0.05);
  k.box(w, h, 0.06, 0, 0, -d / 2 + 0.03, wood, 0.01);
  const n = w > 1.2 ? 2 : 1;
  const pw = n === 2 ? (w - 0.3) / 2 : w - 0.25;
  for (let i = 0; i < n; i++)
    k.box(pw, 0.12, 0.38, -w / 2 + 0.12 + pw / 2 + i * (pw + 0.06), 0.55, -d / 2 + 0.3, fabric('#ffffff'), 0.05);
}

// ---------- plante : cache-pot (modèle ABO) et feuillage ----------

let leafGeo: THREE.BufferGeometry | null = null;

/** Feuille légèrement courbée, base en (0, 0), pointe vers +y, longueur 1. */
function leafGeometry(): THREE.BufferGeometry {
  if (leafGeo) return leafGeo;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.3, 0.15, 0.32, 0.65, 0, 1);
  s.bezierCurveTo(-0.32, 0.65, -0.3, 0.15, 0, 0);
  const g = new THREE.ShapeGeometry(s, 10);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, 0.18 * y * y - 0.12 * Math.abs(x)); // courbure
  }
  g.computeVertexNormals();
  g.userData.shared = true;
  leafGeo = g;
  return g;
}

function foliage(k: Kit, it: Item, base: number, override?: THREE.Material): void {
  const { w, d, h } = it;
  const greens = ['#3d6e35', '#4f8a42', '#2f5c2c', '#5b9a4b'].map((c) => override ?? pbr(c, 'leaf'));
  const stem = override ?? pbr('#4a6b34', 'matte');
  const height = h - base;
  const spread = Math.min(w, d) / 2;
  // tiges et grandes feuilles réparties en spirale (angle d'or), plus hautes au centre
  const n = 26;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = i * 2.39996;
    const r = spread * (0.15 + 0.55 * Math.sqrt(t));
    const top = base + height * (0.35 + 0.5 * (1 - t) * (0.8 + 0.2 * Math.sin(i * 1.7)));
    const sx = Math.cos(a) * r * 0.5;
    const sz = Math.sin(a) * r * 0.5;
    const tip = V(Math.cos(a) * r * 0.75, top, Math.sin(a) * r * 0.75);
    k.bar(V(sx * 0.3, base, sz * 0.3), tip, 0.004, stem);
    const len = Math.min(spread * 0.95, height * 0.38) * (0.75 + (0.35 * ((i * 7) % 5)) / 5);
    const leaf = new THREE.Mesh(leafGeometry(), greens[i % greens.length]);
    leaf.scale.setScalar(len);
    leaf.position.copy(tip);
    // la feuille part de la tige vers l'extérieur et retombe un peu
    leaf.rotation.set(-Math.PI / 2 + 0.55 + 0.35 * t, 0, 0);
    const pivot = new THREE.Group();
    pivot.position.copy(tip);
    leaf.position.set(0, 0, 0);
    pivot.rotation.y = -Math.PI / 2 - a; // l'axe -z local de la feuille pointe vers l'extérieur, à l'angle a
    pivot.add(leaf);
    k.add(pivot);
  }
}

function plant(k: Kit, it: Item, override?: THREE.Material): void {
  const { w, d, h } = it;
  // le cache-pot sur pied occupe le bas de la plante, le feuillage le reste
  const potW = Math.min(w, d) * 0.84;
  const potH = Math.min(h * 0.52, potW * 1.6);
  const pot = modelFor(it, override, { w: potW, h: potH, d: potW });
  if (pot) k.g.add(pot);
  else {
    k.cyl(potW / 2, potH * 0.55, 0, potH * 0.45, 0, override ?? CERAMIC(), 'y', 40, potW / 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.bar(
        V(Math.cos(a) * potW * 0.3, potH * 0.5, Math.sin(a) * potW * 0.3),
        V(Math.cos(a) * potW * 0.48, 0, Math.sin(a) * potW * 0.48),
        0.012,
        override ?? OAK(),
      );
    }
  }
  k.cyl(potW * 0.44, 0.02, 0, potH - 0.03, 0, override ?? pbr('#3b2a1f', 'matte'), 'y', 32);
  foliage(k, it, potH - 0.02, override);
}

/**
 * Construit un objet dans son repère : origine au centre, au sol ;
 * x = largeur, z = profondeur (dos en -z), y = hauteur.
 * `override` remplace tous les matériaux (phase « à démolir »).
 */
export function buildItem(it: Item, override?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit(g, override);
  if (it.type === 'plant') {
    plant(k, it, override);
    return g;
  }
  // vrai modèle quand il existe et qu'il est chargé ; sinon le dessin ci-dessous
  const model = modelFor(it, override);
  if (model) return model;
  const color = it.color ?? catalogEntry(it.type).color;
  const build = B[it.type] ?? FALLBACK[it.type];
  if (build) build(k, it, color);
  else k.box(it.w, it.h, it.d, 0, 0, 0, color, 0.006);
  return g;
}
