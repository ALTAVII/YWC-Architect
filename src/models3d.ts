// Modèles 3D de meubles, tous sous licence CC0 :
//  - réalistes (textures PBR, Poly Haven, polyhaven.com) : fichiers en minuscules/underscores ou « Sofa_01 » ;
//  - simplifiés (Furniture Kit de Kenney, kenney.nl, voir assets/models/LICENSE.txt) : fichiers en camelCase.
// Une partie du catalogue utilise ces modèles ; les autres pièces gardent leur modèle dessiné par le code
// (furniture3d.ts), qui sert aussi de repli tant qu'un modèle charge ou s'il ne se charge pas.
// Chaque modèle n'est chargé que lorsqu'une pièce de ce type apparaît dans la vue 3D.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Item } from './model';

/** type du catalogue → fichier de src/assets/models (sans extension) */
export const MODEL_OF: Record<string, string> = {
  // séjour
  sofa: 'Sofa_01',
  'sofa-2': 'sofa_02',
  'sofa-corner': 'loungeSofaCorner',
  armchair: 'modern_arm_chair_01',
  ottoman: 'Ottoman_01',
  table: 'table',
  'dining-table': 'tableCross',
  'round-table': 'round_wooden_table_01',
  chair: 'dining_chair_02',
  'coffee-table': 'modern_coffee_table_01',
  'tv-unit': 'cabinetTelevision',
  bookshelf: 'wooden_display_shelves_01',
  desk: 'desk',
  sideboard: 'modern_wooden_cabinet',
  console: 'sideTable',
  'shoe-rack': 'bookcaseClosed',
  stool: 'stoolBarSquare',
  'bar-stool': 'stoolBar',
  'desk-chair': 'chairDesk',
  // chambre
  'bed-double': 'bedDouble',
  'bed-140': 'bedDouble',
  'bed-king': 'bedDouble',
  'bed-single': 'bedSingle',
  dresser: 'painted_wooden_cabinet',
  nightstand: 'side_table_01',
  'dressing-table': 'sideTableDrawers',
  'tall-cabinet': 'bookcaseClosedDoors',
  // cuisine
  'base-cabinet': 'kitchenCabinet',
  'wall-cabinet': 'kitchenCabinetUpper',
  'kitchen-sink': 'kitchenSink',
  'sink-double': 'kitchenSink',
  cooktop: 'kitchenStoveElectric',
  cooker: 'electric_stove',
  fridge: 'kitchenFridge',
  'american-fridge': 'kitchenFridgeLarge',
  freezer: 'kitchenFridgeSmall',
  island: 'kitchenBar',
  'range-hood': 'hoodModern',
  microwave: 'kitchenMicrowave',
  // salle de bain
  wc: 'toilet',
  washbasin: 'bathroomSink',
  vanity: 'bathroomCabinetDrawer',
  'double-vanity': 'bathroomCabinetDrawer',
  shower: 'shower',
  'walk-in-shower': 'showerRound',
  bathtub: 'bathtub',
  'washing-machine': 'washer',
  dryer: 'dryer',
  mirror: 'ornate_mirror_01',
  // éclairage et décoration
  'wall-light': 'lampWall',
  light: 'lampSquareCeiling',
  plant: 'potted_plant_02',
  'floor-lamp': 'lampRoundFloor',
  tv: 'televisionModern',
  rug: 'rugRectangle',
  'coat-rack': 'coatRackStanding',
};

/** modèles dont l'avant n'est pas vers +z : rotation (radians, autour de y) qui le remet de face */
const FRONT_FIX: Record<string, number> = {
  wooden_display_shelves_01: Math.PI / 2,
};

/** chargeurs paresseux : chaque fichier devient un petit module qui ne se charge qu'à la demande */
const sources = import.meta.glob<string>('./assets/models/*.glb', { query: '?inline', import: 'default' });

/** nom de fichier de chaque modèle embarqué (sans extension) */
export const MODEL_FILES: string[] = Object.keys(sources).map((p) => p.replace(/^.*\/|\.glb$/g, ''));

interface Prepared {
  /** modèle recentré : centre en x et z, posé sur y = 0 */
  root: THREE.Object3D;
  size: THREE.Vector3;
}

const cache = new Map<string, Prepared | 'failed'>();
const pending = new Map<string, Promise<void>>();
let onReady: () => void = () => {};
let environment: THREE.Texture | null = null;

const ENV_INTENSITY = 0.6;

function lit(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      m.envMap = environment;
      m.envMapIntensity = ENV_INTENSITY;
      m.needsUpdate = true;
    }
  });
}

/** Éclairage d'ambiance (reflets) des modèles ; null pour le retirer. Appliqué aussi aux modèles chargés plus tard. */
export function setModelEnvironment(texture: THREE.Texture | null): void {
  environment = texture;
  for (const m of cache.values()) if (m !== 'failed') lit(m.root);
}

/** `fn` est appelée quand un modèle vient d'arriver (pour redessiner la vue). */
export function onModelsReady(fn: () => void): void {
  onReady = fn;
}

async function load(file: string): Promise<void> {
  try {
    const src = sources[`./assets/models/${file}.glb`];
    if (!src) throw new Error(`modèle absent : ${file}`);
    const buffer = await (await fetch(await src())).arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buffer, '');
    const scene = gltf.scene;
    scene.rotation.y = FRONT_FIX[file] ?? 0;
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene, true); // précis : tient compte des rotations des pièces du modèle
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const root = new THREE.Group();
    scene.position.set(-c.x, -box.min.y, -c.z);
    root.add(scene);
    root.traverse((o) => {
      // la géométrie est partagée par toutes les copies : la vue ne doit pas la libérer
      if (o instanceof THREE.Mesh) o.geometry.userData.shared = true;
    });
    if (environment) lit(root);
    cache.set(file, { root, size });
  } catch {
    cache.set(file, 'failed');
  }
}

function request(file: string): void {
  if (cache.has(file) || pending.has(file)) return;
  const p = load(file).finally(() => {
    pending.delete(file);
    onReady();
  });
  pending.set(file, p);
}

/** Charge les modèles (tous, ou ceux des types donnés) ; utile avant un export ou pour les tests. */
export async function preloadModels(types: string[] = Object.keys(MODEL_OF)): Promise<void> {
  const files = [...new Set(types.map((t) => MODEL_OF[t]).filter(Boolean))];
  files.forEach(request);
  await Promise.all(files.map((f) => pending.get(f)));
}

const tinted = new Map<string, THREE.Material>();

function tintOf(material: THREE.Material, color: THREE.Color): THREE.Material {
  const key = `${material.uuid}|${color.getHexString()}`;
  let m = tinted.get(key);
  if (!m) {
    m = material.clone();
    (m as THREE.MeshStandardMaterial).color.multiply(color);
    tinted.set(key, m);
  }
  return m;
}

/**
 * Modèle de la pièce, mis à l'échelle de ses dimensions (largeur, hauteur, profondeur), ou null s'il n'y en a pas
 * (type sans modèle, ou modèle pas encore chargé : le chargement démarre et `onModelsReady` prévient).
 * `override` remplace toutes les matières (phase « à démolir »).
 */
export function modelFor(it: Item, override?: THREE.Material): THREE.Group | null {
  const file = MODEL_OF[it.type];
  if (!file) return null;
  const m = cache.get(file);
  if (!m) {
    request(file);
    return null;
  }
  if (m === 'failed') return null;
  const g = new THREE.Group();
  g.add(m.root.clone(true));
  g.scale.set(it.w / (m.size.x || 1), it.h / (m.size.y || 1), it.d / (m.size.z || 1));
  const tint = !override && it.color ? new THREE.Color(it.color) : null;
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (override) o.material = override;
    else if (tint) o.material = tintOf(o.material as THREE.Material, tint);
  });
  return g;
}
