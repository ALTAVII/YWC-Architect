// Modèles 3D de meubles : « Furniture Kit » de Kenney (www.kenney.nl), licence CC0 (voir assets/models/LICENSE.txt).
// Une partie du catalogue utilise ces modèles ; les autres pièces gardent leur modèle dessiné par le code
// (furniture3d.ts), qui sert aussi de repli tant qu'un modèle charge ou s'il ne se charge pas.
// Chaque modèle n'est chargé que lorsqu'une pièce de ce type apparaît dans la vue 3D.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Item } from './model';

/** type du catalogue → fichier de src/assets/models (sans extension) */
export const MODEL_OF: Record<string, string> = {
  // séjour
  sofa: 'loungeSofa',
  'sofa-2': 'loungeSofa',
  'sofa-corner': 'loungeSofaCorner',
  armchair: 'loungeChair',
  ottoman: 'loungeSofaOttoman',
  table: 'table',
  'dining-table': 'tableCross',
  'round-table': 'tableRound',
  chair: 'chair',
  'coffee-table': 'tableCoffee',
  'tv-unit': 'cabinetTelevision',
  bookshelf: 'bookcaseOpen',
  desk: 'desk',
  sideboard: 'cabinetTelevisionDoors',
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
  dresser: 'cabinetBedDrawer',
  nightstand: 'cabinetBedDrawerTable',
  'dressing-table': 'sideTableDrawers',
  'tall-cabinet': 'bookcaseClosedDoors',
  // cuisine
  'base-cabinet': 'kitchenCabinet',
  'wall-cabinet': 'kitchenCabinetUpper',
  'kitchen-sink': 'kitchenSink',
  'sink-double': 'kitchenSink',
  cooktop: 'kitchenStoveElectric',
  cooker: 'kitchenStove',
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
  mirror: 'bathroomMirror',
  // éclairage et décoration
  'wall-light': 'lampWall',
  light: 'lampSquareCeiling',
  plant: 'pottedPlant',
  'floor-lamp': 'lampRoundFloor',
  tv: 'televisionModern',
  rug: 'rugRectangle',
  'coat-rack': 'coatRackStanding',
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
