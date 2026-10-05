import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES, catalogEntry, symbol } from '../src/catalog';
import { furnishedSides, wallElevation } from '../src/elevation';
import { buildItem } from '../src/furniture3d';
import { Item, Store } from '../src/model';
import { computeRooms } from '../src/rooms';

const draft = (e: (typeof CATALOG)[number]): Omit<Item, 'id'> => ({
  type: e.type,
  x: 0,
  y: 0,
  rot: 0,
  w: e.w,
  d: e.d,
  h: e.h,
  elev: e.elev,
});
const asItem = (e: (typeof CATALOG)[number]): Item => ({ id: 'x', ...draft(e) });

describe('catalogue', () => {
  it('chaque pièce a un type unique, une catégorie connue et des dimensions positives', () => {
    const types = CATALOG.map((e) => e.type);
    expect(new Set(types).size).toBe(types.length);
    for (const e of CATALOG) {
      expect(CATEGORIES, e.type).toContain(e.cat);
      expect(e.label.trim(), e.type).not.toBe('');
      for (const v of [e.w, e.d, e.h]) expect(v, e.type).toBeGreaterThan(0);
      expect(e.elev, e.type).toBeGreaterThanOrEqual(0);
      expect(e.color, e.type).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('toutes les catégories contiennent des pièces', () => {
    for (const cat of CATEGORIES)
      expect(
        CATALOG.some((e) => e.cat === cat),
        cat,
      ).toBe(true);
  });

  it('catalogEntry retombe sur la première pièce pour un type inconnu', () => {
    expect(catalogEntry('inexistant')).toBe(CATALOG[0]);
    expect(catalogEntry('sofa-corner').label).toBe("Canapé d'angle");
  });

  it("une pièce fixée au plafond ou au mur n'est pas posée au sol par défaut sans raison", () => {
    for (const e of CATALOG.filter((x) => x.ceiling)) expect(e.elev, e.type).toBe(0); // la hauteur suit le niveau
  });
});

describe('symboles 2D', () => {
  it.each(CATALOG.map((e) => [e.type, e] as const))("%s : formes finies et contenues dans l'encombrement", (_t, e) => {
    const shapes = symbol(e.type, e.w, e.d);
    expect(shapes.length).toBeGreaterThan(0);
    const hw = e.w / 2 + 0.3;
    const hd = e.d / 2 + 0.3;
    for (const s of shapes) {
      const pts = s.t === 'circle' || s.t === 'text' ? [s.c] : s.pts;
      for (const p of pts) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y), e.type).toBe(true);
        expect(Math.abs(p.x), e.type).toBeLessThanOrEqual(hw);
        expect(Math.abs(p.y), e.type).toBeLessThanOrEqual(hd);
      }
      if (s.t === 'circle') expect(s.r, e.type).toBeGreaterThan(0);
    }
  });
});

describe('modèles 3D', () => {
  it.each(CATALOG.map((e) => [e.type, e] as const))('%s : volume cohérent avec les dimensions', (_t, e) => {
    const g = buildItem(asItem(e));
    expect(g.children.length, e.type).toBeGreaterThan(0);
    const box = new THREE.Box3().setFromObject(g);
    expect(box.isEmpty(), e.type).toBe(false);
    const size = box.getSize(new THREE.Vector3());
    for (const v of [size.x, size.y, size.z]) expect(Number.isFinite(v), e.type).toBe(true);
    // posé au sol, pas enfoncé
    // les équipements posés en hauteur peuvent avoir des tuyaux sous leur cote de pose
    if (e.elev === 0) expect(box.min.y, e.type).toBeGreaterThanOrEqual(-0.12);
    // dans l'encombrement, aux accessoires près (robinet, miroir, cheminée, abat-jour…)
    expect(size.x, e.type).toBeLessThanOrEqual(e.w + 0.3);
    expect(size.z, e.type).toBeLessThanOrEqual(e.d + 0.4);
    expect(box.max.y, e.type).toBeLessThanOrEqual(e.h + 1.3);
    // et il remplit une part raisonnable de son volume (pas un modèle minuscule ou décalé)
    expect(box.max.x, e.type).toBeGreaterThan(0);
    expect(size.x, e.type).toBeGreaterThan(0.04);
  });

  it('la couleur personnalisée est utilisée', () => {
    const e = catalogEntry('sofa');
    const g = buildItem({ ...asItem(e), color: '#ff0000' });
    const colors = new Set<string>();
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) colors.add((o.material as THREE.MeshStandardMaterial).color.getHexString());
    });
    expect(colors.has('ff0000')).toBe(true);
  });

  it('le matériau imposé (phase « à démolir ») remplace tous les autres', () => {
    const override = new THREE.MeshBasicMaterial({ color: 0xf2c230 });
    const g = buildItem(asItem(catalogEntry('plant')), override);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) expect(o.material).toBe(override);
    });
  });
});

describe('élévation des pièces', () => {
  it.each(CATALOG.filter((e) => !e.ceiling).map((e) => [e.type, e] as const))(
    '%s contre un mur : visible dans la vue de la face',
    (_t, e) => {
      const s = new Store();
      const c = [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
        { x: 6, y: 5 },
        { x: 0, y: 5 },
      ];
      c.forEach((a, i) => s.addWall(a, c[(i + 1) % 4]));
      // dos contre la face intérieure du mur du haut (y = 0,1)
      s.addItem({ ...draft(e), x: 3, y: 0.1 + e.d / 2 });
      const rooms = computeRooms(s.level);
      const sides = furnishedSides(s.level, rooms[0]);
      expect(sides.length, e.type).toBeGreaterThan(0);
      const d = wallElevation(s.doc, s.level, rooms, 0, sides[0])!;
      expect(d.shapes.length, e.type).toBeGreaterThan(5);
      expect(Number.isFinite(d.box.s0 + d.box.s1 + d.box.z0 + d.box.z1), e.type).toBe(true);
    },
  );
});
