// Modèles 3D des meubles : Amazon Berkeley Objects (ABO), licence CC BY 4.0 (voir assets/models/CREDITS.md).
// Un seul jeu de modèles réalistes, de la même chaîne de production (gammes Rivet, Movian, Stone & Beam…),
// pour le mobilier et la décoration. La cuisine, la salle de bain, l'électroménager et les équipements
// techniques sont dessinés par le code (furniture3d.ts), dans les mêmes matières.
// Chaque modèle n'est chargé que lorsqu'une pièce de ce type apparaît dans la vue 3D.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { withEnvironment } from './materials3d';
import type { Item } from './model';

/** type du catalogue → identifiant ABO du modèle (fichier src/assets/models/<id>.glb) */
export const MODEL_OF: Record<string, string> = {
  // séjour
  sofa: 'B07B4M6CN1', // Rivet Berkshire, canapé 3 places
  'sofa-2': 'B07B4ML4BY', // Rivet Edgewest, canapé 2 places
  'sofa-corner': 'B07BW8PWF6', // Rivet Edgewest, canapé d'angle (méridienne à droite)
  armchair: 'B07B4GZ675', // Rivet Berkshire, fauteuil
  ottoman: 'B071PDYXKC', // Rivet Ava, pouf
  chair: 'B07B83KVGK', // Rivet, chaise en bois naturel
  'desk-chair': 'B07HSL2HJZ', // Rivet, chaise de bureau pivotante
  'bar-stool': 'B07HSFJ2PF', // Rivet, tabouret de bar métal noir et chêne
  'coffee-table': 'B072ZMVR53', // Rivet Hairpin, table basse
  console: 'B075YQ46KX', // Rivet Industrial, console
  table: 'B075YQXRJM', // Rivet, table minimaliste en noyer
  'dining-table': 'B07QGWMTDY', // Rivet Fulton, grande table
  'round-table': 'B07B78LZQC', // Rivet Ian, table ronde
  'tv-unit': 'B07HSG5DGP', // Rivet Roxmere, meuble TV
  bookshelf: 'B07HSCJZQM', // Rivet Roxmere, bibliothèque échelle
  sideboard: 'B07TR659G8', // Movian Ems, buffet
  desk: 'B07TP5MKP3', // Movian Ems, bureau
  'shoe-rack': 'B07GFLD22Q', // Movian Inari, meuble à chaussures
  // chambre
  'bed-double': 'B0719SNKSY', // Rivet West, lit plateforme en chêne
  'bed-140': 'B0719SNKSY',
  'bed-king': 'B0719SNKSY',
  'bed-single': 'B0719SNKSY',
  nightstand: 'B07177355J', // Rivet West, chevet
  dresser: 'B071FJR479', // Rivet West, commode 6 tiroirs
  wardrobe: 'B07GFFPKFV', // Movian Inari, armoire
  'wardrobe-sliding': 'B07GFSJ69T', // Movian Kolva, placard coulissant
  // salle de bain, éclairage, décoration
  mirror: 'B07B92C9WT', // Rivet, miroir cadre noir
  light: 'B082DPXR2Z', // Rivet, plafonnier dôme noir
  'wall-light': 'B07HK5CDRQ', // Stone & Beam, applique noire
  'floor-lamp': 'B073P484RR', // Rivet, lampadaire trépied
  rug: 'B07HSHMPYW', // Rivet, tapis gris
  plant: 'B07HSGPBPR', // Rivet Surrey, cache-pot sur pied (le feuillage est dessiné par le code)
  'coat-rack': 'B01MRT550V', // AmazonBasics, portemanteau mural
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
    scene.position.set(scene.position.x - c.x, scene.position.y - box.min.y, scene.position.z - c.z);
    root.add(scene);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // la géométrie est partagée par toutes les copies : la vue ne doit pas la libérer
      o.geometry.userData.shared = true;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) withEnvironment(m, 0.6);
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
    m = withEnvironment(material.clone());
    (m as THREE.MeshStandardMaterial).color.multiply(color);
    tinted.set(key, m);
  }
  return m;
}

/** Encombrement à remplir : par défaut celui de la pièce (largeur, hauteur, profondeur). */
export interface Fit {
  w: number;
  h: number;
  d: number;
}

/**
 * Modèle de la pièce mis à l'échelle de `fit` (par défaut ses propres dimensions), ou null s'il n'y en a pas
 * (type sans modèle, ou modèle pas encore chargé : le chargement démarre et `onModelsReady` prévient).
 * `override` remplace toutes les matières (phase « à démolir »).
 */
export function modelFor(it: Item, override?: THREE.Material, fit: Fit = it): THREE.Group | null {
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
  g.scale.set(fit.w / (m.size.x || 1), fit.h / (m.size.y || 1), fit.d / (m.size.z || 1));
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
