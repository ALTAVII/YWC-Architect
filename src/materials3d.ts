// Matières réalistes (PBR) des meubles et équipements dessinés par le code, et éclairage d'ambiance (reflets)
// partagé avec les modèles 3D : laqué, bois, inox, chrome, céramique, verre, pierre, tissu…
import * as THREE from 'three';

let environment: THREE.Texture | null = null;
/** matières qui reçoivent l'éclairage d'ambiance (mises à jour quand il change) */
const lit = new Set<THREE.MeshStandardMaterial>();

/** Éclairage d'ambiance (reflets), créé par la vue 3D ; null pour le retirer. */
export function setEnvironment(texture: THREE.Texture | null): void {
  environment = texture;
  for (const m of lit) {
    m.envMap = texture;
    m.needsUpdate = true;
  }
}

/** Branche une matière sur l'éclairage d'ambiance (y compris celui créé plus tard). */
export function withEnvironment<T extends THREE.Material>(m: T, intensity?: number): T {
  if (m instanceof THREE.MeshStandardMaterial) {
    m.envMap = environment;
    if (intensity !== undefined) m.envMapIntensity = intensity;
    lit.add(m);
  }
  return m;
}

export type Finish =
  | 'matte'
  | 'satin'
  | 'lacquer'
  | 'wood'
  | 'steel'
  | 'brushed'
  | 'chrome'
  | 'metal'
  | 'ceramic'
  | 'glass'
  | 'blackglass'
  | 'plastic'
  | 'stone'
  | 'fabric'
  | 'rubber'
  | 'leaf'
  | 'light';

const cache = new Map<string, THREE.Material>();

/** Veinage de bois discret (texture calculée une fois), seulement dans un navigateur. */
let grain: THREE.Texture | null | undefined;
function woodGrain(): THREE.Texture | null {
  if (grain !== undefined) return grain;
  grain = null;
  if (typeof document === 'undefined') return grain;
  try {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (!ctx || typeof ctx.createLinearGradient !== 'function') return grain;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    // fibres : bandes fines plus ou moins sombres, légèrement ondulées
    for (let y = 0; y < c.height; y += 1) {
      const v = 0.94 + 0.025 * Math.sin(y * 0.045) + 0.015 * Math.sin(y * 0.19 + 1.3) + (Math.random() - 0.5) * 0.02;
      const g = Math.round(255 * Math.min(1, v));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(0, y, c.width, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1, 1);
    grain = t;
  } catch {
    grain = null;
  }
  return grain;
}

/** Matière partagée : couleur + finition (et opacité, lumière émise). */
export function pbr(
  color: string,
  finish: Finish = 'satin',
  opts: { opacity?: number; emissive?: string } = {},
): THREE.Material {
  const key = `${finish}|${color}|${opts.opacity ?? 1}|${opts.emissive ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = new THREE.Color(color);
  let m: THREE.MeshStandardMaterial;
  switch (finish) {
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0 });
      withEnvironment(m, 0.45);
      break;
    case 'lacquer':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 });
      withEnvironment(m, 0.8);
      break;
    case 'wood':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, map: woodGrain() });
      withEnvironment(m, 0.55);
      break;
    case 'steel':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.9 });
      withEnvironment(m, 1);
      break;
    case 'brushed':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.85 });
      withEnvironment(m, 0.9);
      break;
    case 'chrome':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.07, metalness: 1 });
      withEnvironment(m, 1.1);
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.55 });
      withEnvironment(m, 0.7);
      break;
    case 'ceramic':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 });
      withEnvironment(m, 0.9);
      break;
    case 'glass':
      m = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.03,
        metalness: 0,
        transparent: true,
        opacity: opts.opacity ?? 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      withEnvironment(m, 1.3);
      break;
    case 'blackglass':
      m = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        transparent: (opts.opacity ?? 1) < 1,
        opacity: opts.opacity ?? 1,
      });
      withEnvironment(m, 1);
      break;
    case 'plastic':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 });
      withEnvironment(m, 0.6);
      break;
    case 'stone':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 0.35, clearcoatRoughness: 0.3 });
      withEnvironment(m, 0.7);
      break;
    case 'fabric':
      m = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.95,
        sheen: 0.6,
        sheenRoughness: 0.8,
        sheenColor: c.clone().offsetHSL(0, 0, 0.15),
      });
      withEnvironment(m, 0.3);
      break;
    case 'rubber':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 });
      withEnvironment(m, 0.2);
      break;
    case 'leaf':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide });
      withEnvironment(m, 0.5);
      break;
    case 'light':
      m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.5,
        emissive: new THREE.Color(opts.emissive ?? color),
        emissiveIntensity: 1,
        transparent: (opts.opacity ?? 1) < 1,
        opacity: opts.opacity ?? 1,
      });
      break;
    default:
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 });
      withEnvironment(m, 0.65);
  }
  if (finish !== 'glass' && finish !== 'light' && (opts.opacity ?? 1) < 1) {
    m.transparent = true;
    m.opacity = opts.opacity!;
  }
  if (opts.emissive && finish !== 'light') {
    m.emissive = new THREE.Color(opts.emissive);
    m.emissiveIntensity = 0.9;
  }
  cache.set(key, m);
  return m;
}

/** Couleurs de base, dans l'esprit des meubles ABO : blanc mat, chêne, noir, inox. */
export const PALETTE = {
  white: '#f2f2f0',
  offWhite: '#e9e6df',
  oak: '#c49a6c',
  walnut: '#6a4a33',
  black: '#1f2023',
  anthracite: '#3a3d42',
  steel: '#c8cbcf',
  chrome: '#eef0f3',
  ceramic: '#f7f7f5',
  quartz: '#e6e3dc',
  concrete: '#b9b6b0',
  glass: '#dce9ef',
  blackGlass: '#0d0e10',
  rubber: '#2a2b2e',
  brass: '#b08d57',
} as const;
