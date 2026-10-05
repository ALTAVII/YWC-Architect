import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CATALOG, catalogEntry } from '../src/catalog';
import { buildItem } from '../src/furniture3d';
import type { Item } from '../src/model';
import { MODEL_FILES, MODEL_OF, modelFor, onModelsReady, preloadModels } from '../src/models3d';

// Les modèles réalistes ont des textures WebP : GLTFLoader les décode avec le navigateur (Image pour détecter
// le WebP, createImageBitmap pour décoder). Node n'a ni l'un ni l'autre : on les simule, la forme du modèle
// (géométrie, échelle, orientation) est ce que ces tests vérifient.
vi.stubGlobal(
  'Image',
  class {
    height = 1;
    width = 1;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => this.onload?.());
    }
  },
);
vi.stubGlobal('self', globalThis); // ImageBitmapLoader de three appelle self.createImageBitmap
vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));

// Sous Vitest les modèles de plus de 4 ko ne sont pas intégrés en data URL mais servis par chemin
// (/src/assets/models/x.glb) : on les lit sur le disque, comme le ferait le serveur de développement.
const realFetch = globalThis.fetch;
vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  const m = /^\/src\/assets\/models\/([\w-]+\.glb)/.exec(String(url));
  if (!m) return realFetch(url, init);
  const b = readFileSync(`src/assets/models/${m[1]}`);
  return { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } as Response;
});

const draft = (type: string, extra: Partial<Item> = {}): Item => {
  const e = catalogEntry(type);
  return { id: 'x', type, x: 0, y: 0, rot: 0, w: e.w, d: e.d, h: e.h, elev: e.elev, ...extra };
};

const sizeOf = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g, true).getSize(new THREE.Vector3());

describe('correspondance catalogue → modèles', () => {
  it('chaque type associé existe au catalogue', () => {
    const types = new Set(CATALOG.map((e) => e.type));
    for (const t of Object.keys(MODEL_OF)) expect(types.has(t), t).toBe(true);
  });

  it('chaque modèle associé est embarqué, et aucun fichier embarqué ne reste inutilisé', () => {
    const used = new Set(Object.values(MODEL_OF));
    for (const f of used) expect(MODEL_FILES, f).toContain(f);
    for (const f of MODEL_FILES) expect(used.has(f), f).toBe(true);
    const onDisk = readdirSync('src/assets/models').filter((f) => f.endsWith('.glb'));
    expect(onDisk.sort()).toEqual(MODEL_FILES.map((f) => `${f}.glb`).sort());
  });

  it('chaque modèle est crédité (licence CC BY 4.0 : attribution obligatoire)', () => {
    expect(existsSync('src/assets/models/CREDITS.md')).toBe(true);
    const credits = readFileSync('src/assets/models/CREDITS.md', 'utf8');
    expect(credits).toContain('CC BY 4.0');
    for (const f of MODEL_FILES) expect(credits, f).toContain('`' + f + '`');
  });
});

describe('modèles chargés', () => {
  beforeAll(async () => {
    await preloadModels();
  });

  // la plante est un assemblage (cache-pot du modèle + feuillage dessiné) : testée à part
  const plain = Object.keys(MODEL_OF).filter((t) => t !== 'plant');

  it.each(plain)('%s : le modèle remplit exactement ses dimensions, posé au sol et centré', (type) => {
    const it = draft(type);
    // le vrai modèle est chargé (et non le repli dessiné par le code, dont les dimensions coïncident souvent)
    expect(modelFor(it), type).not.toBeNull();
    const g = buildItem(it);
    const box = new THREE.Box3().setFromObject(g, true);
    const s = box.getSize(new THREE.Vector3());
    expect(s.x).toBeCloseTo(it.w, 3);
    expect(s.y).toBeCloseTo(it.h, 3);
    expect(s.z).toBeCloseTo(it.d, 3);
    expect(box.min.y).toBeCloseTo(0, 3);
    const c = box.getCenter(new THREE.Vector3());
    expect(c.x).toBeCloseTo(0, 3);
    expect(c.z).toBeCloseTo(0, 3);
  });

  it("plante : cache-pot du modèle en bas, feuillage jusqu'en haut", () => {
    const it = draft('plant');
    expect(modelFor(it, undefined, { w: 0.4, h: 0.6, d: 0.4 })).not.toBeNull();
    const box = new THREE.Box3().setFromObject(buildItem(it), true);
    const s = box.getSize(new THREE.Vector3());
    expect(box.min.y).toBeCloseTo(0, 3);
    expect(s.y).toBeGreaterThan(it.h * 0.75);
    expect(s.y).toBeLessThan(it.h * 1.1);
    expect(s.x).toBeLessThan(it.w * 1.6);
    expect(s.z).toBeLessThan(it.d * 1.6);
  });

  it("suit les dimensions modifiées par l'utilisateur", () => {
    const g = buildItem(draft('sofa', { w: 3, d: 1.2, h: 1 }));
    const s = sizeOf(g);
    expect([s.x, s.y, s.z].map((v) => +v.toFixed(3))).toEqual([3, 1, 1.2]);
  });

  it('chaque copie est indépendante mais partage la géométrie', () => {
    const a = buildItem(draft('chair'));
    const b = buildItem(draft('chair', { w: 1, d: 1, h: 2 }));
    expect(a).not.toBe(b);
    expect(sizeOf(a).x).not.toBeCloseTo(sizeOf(b).x, 3);
    const geo = (g: THREE.Object3D) => {
      let first: THREE.BufferGeometry | undefined;
      g.traverse((o) => {
        if (!first && o instanceof THREE.Mesh) first = o.geometry;
      });
      return first!;
    };
    expect(geo(a)).toBe(geo(b));
    expect(geo(a).userData.shared).toBe(true);
  });

  it('les ombres sont activées', () => {
    buildItem(draft('table')).traverse((o) => {
      if (o instanceof THREE.Mesh) {
        expect(o.castShadow).toBe(true);
        expect(o.receiveShadow).toBe(true);
      }
    });
  });

  it('la phase « à démolir » remplace toutes les matières', () => {
    const override = new THREE.MeshBasicMaterial({ color: 0xf2c230 });
    const g = buildItem(draft('wc'), override);
    let meshes = 0;
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        meshes++;
        expect(o.material).toBe(override);
      }
    });
    expect(meshes).toBeGreaterThan(0);
  });

  it('une couleur choisie teinte le modèle sans modifier le modèle partagé', () => {
    const colorsOf = (g: THREE.Object3D) => {
      const out: string[] = [];
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) out.push((o.material as THREE.MeshStandardMaterial).color.getHexString());
      });
      return out;
    };
    const plain = colorsOf(buildItem(draft('armchair')));
    const red = colorsOf(buildItem(draft('armchair', { color: '#ff0000' })));
    expect(red).not.toEqual(plain);
    for (const c of red) expect(c.slice(2)).toBe('0000'); // plus de vert ni de bleu
    expect(colorsOf(buildItem(draft('armchair')))).toEqual(plain);
  });
});

describe('repli sur le modèle dessiné par le code', () => {
  it("un type sans modèle n'en a pas, et buildItem le construit quand même", () => {
    expect(MODEL_OF.piano).toBeUndefined();
    expect(modelFor(draft('piano'))).toBeNull();
    const g = buildItem(draft('piano'));
    expect(g.children.length).toBeGreaterThan(0);
  });

  it('une pièce avec modèle est construite tout de suite, même avant la fin du chargement', async () => {
    // modules neufs : rien n'est encore chargé ; l'appel ne renvoie jamais un résultat vide
    vi.resetModules();
    const fresh = await import('../src/furniture3d');
    const g = fresh.buildItem(draft('sofa'));
    expect(g.children.length).toBeGreaterThan(0);
  });
});

describe('chargement asynchrone', () => {
  it('prévient quand un modèle arrive, puis le sert', async () => {
    vi.resetModules();
    const fresh = await import('../src/models3d');
    const ready = vi.fn();
    fresh.onModelsReady(ready);
    const it = draft('plant');
    expect(fresh.modelFor(it)).toBeNull(); // lance le chargement
    await fresh.preloadModels(['plant']);
    expect(ready).toHaveBeenCalled();
    expect(fresh.modelFor(it)).not.toBeNull();
  });

  it('onModelsReady remplace le précédent abonné', () => {
    const a = vi.fn();
    const b = vi.fn();
    onModelsReady(a);
    onModelsReady(b);
    expect(a).not.toHaveBeenCalled();
  });
});
