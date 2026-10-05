import { describe, expect, it } from 'vitest';
import {
  FACADES,
  compass,
  elevationEntries,
  facadeDrawing,
  findEntry,
  furnishedSides,
  sectionDrawing,
  sideOfItem,
  wallElevation,
} from '../src/elevation';
import { Store } from '../src/model';
import { computeRooms, roomsFor } from '../src/rooms';

/** Pièce 4 × 3 m : murs dans l'ordre haut, droite, bas, gauche. */
function house(): Store {
  const s = new Store();
  const c = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 3 },
    { x: 0, y: 3 },
  ];
  c.forEach((a, i) => s.addWall(a, c[(i + 1) % 4]));
  return s;
}

describe('compass', () => {
  it("donne les 8 directions avec le nord vers le haut de l'écran", () => {
    expect(compass({ x: 0, y: -1 }, 0)).toBe('nord');
    expect(compass({ x: 1, y: 0 }, 0)).toBe('est');
    expect(compass({ x: 0, y: 1 }, 0)).toBe('sud');
    expect(compass({ x: -1, y: 0 }, 0)).toBe('ouest');
    expect(compass({ x: 1, y: -1 }, 0)).toBe('nord-est');
  });

  it('suit la rotation du nord du projet', () => {
    // nord tourné de 90° : il pointe vers la droite de l'écran
    expect(compass({ x: 1, y: 0 }, 90)).toBe('nord');
    expect(compass({ x: 0, y: -1 }, 90)).toBe('ouest');
  });
});

describe('liste des vues', () => {
  it('propose un mur par face de pièce, puis les façades', () => {
    const s = house();
    const rooms = computeRooms(s.level);
    const entries = elevationEntries(s.doc, s.level, rooms);
    expect(entries.filter((e) => e.room !== undefined)).toHaveLength(4);
    expect(entries.filter((e) => e.group === 'Façades').map((e) => e.label)).toEqual(FACADES.map((n) => `Façade ${n}`));
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
  });

  it('ajoute les coupes et retrouve une vue après recalcul des pièces', () => {
    const s = house();
    const sec = s.addSection({ x: -1, y: 1.5 }, { x: 5, y: 1.5 });
    const rooms = computeRooms(s.level);
    const entries = elevationEntries(s.doc, s.level, rooms);
    const e = entries.find((x) => x.key === `section:${sec.id}`)!;
    expect(e.label).toBe(`Coupe ${sec.name}-${sec.name}`);
    expect(findEntry(entries, e.target, rooms)).toBe(e);
    expect(findEntry(entries, null, rooms)).toBeUndefined();
    const wall = entries.find((x) => x.room === 0)!;
    expect(findEntry(entries, wall.target, rooms)?.room).toBe(0);
  });

  it('une cote une vue de mur par face seulement si elle a une ouverture ou un meuble', () => {
    const s = house();
    const rooms = computeRooms(s.level);
    expect(furnishedSides(s.level, rooms[0])).toEqual([]);
    s.addOpening(s.level.walls[0], 'door', 2);
    expect(furnishedSides(s.level, rooms[0])).toHaveLength(1);
  });
});

describe('élévations', () => {
  it('dessine une face avec ses ouvertures', () => {
    const s = house();
    s.addOpening(s.level.walls[0], 'window', 2);
    const rooms = computeRooms(s.level);
    const si = furnishedSides(s.level, rooms[0])[0];
    const d = wallElevation(s.doc, s.level, rooms, 0, si)!;
    expect(d.shapes.length).toBeGreaterThan(3);
    expect(d.shapes.some((sh) => sh.t === 'dim')).toBe(true);
    const lengths = d.box.s1 - d.box.s0;
    expect(lengths).toBeGreaterThan(3);
    expect(lengths).toBeLessThan(8);
    expect(d.focus).toBeDefined();
  });

  it("retourne null pour une pièce ou une face qui n'existe pas", () => {
    const s = house();
    const rooms = computeRooms(s.level);
    expect(wallElevation(s.doc, s.level, rooms, 5, 0)).toBeNull();
    expect(wallElevation(s.doc, s.level, rooms, 0, 9)).toBeNull();
  });

  it('une coupe traverse la pièce : elle contient du poché', () => {
    const s = house();
    const sec = s.addSection({ x: -1, y: 1.5 }, { x: 5, y: 1.5 });
    const d = sectionDrawing(s.doc, sec, (l) => roomsFor(l, s.version));
    expect(d.shapes.some((sh) => sh.t === 'poly')).toBe(true);
    expect(d.box.s1).toBeGreaterThan(d.box.s0);
    expect(d.box.z1).toBeGreaterThan(d.box.z0);
  });

  it('dessine les quatre façades, nommées selon les points cardinaux', () => {
    const s = house();
    const titles = [0, 1, 2, 3].map((i) => facadeDrawing(s.doc, i, s.level.id, (l) => roomsFor(l, s.version))?.title);
    expect(titles).toEqual(FACADES.map((n) => `Façade ${n}`));
  });

  it('pas de façade sans mur', () => {
    const s = new Store();
    expect(facadeDrawing(s.doc, 0, s.level.id, (l) => roomsFor(l, s.version))).toBeNull();
  });
});

describe('sideOfItem', () => {
  it('trouve la face contre laquelle un meuble est posé', () => {
    const s = house();
    // contre le mur du haut, à l'intérieur de la pièce
    s.addItem({ type: 'sofa', x: 2, y: 0.5, rot: 0, w: 1.8, d: 0.9, h: 0.8, elev: 0 });
    const rooms = computeRooms(s.level);
    const m = sideOfItem(rooms, s.level.items[0]);
    expect(m).not.toBeNull();
    const side = rooms[m!.room].sides[m!.side];
    // la face trouvée est horizontale (y constant), côté haut
    expect(Math.abs(side.a.y - side.b.y)).toBeLessThan(1e-6);
    expect(side.a.y).toBeLessThan(1);
  });

  it('retourne null pour un meuble hors de toute pièce', () => {
    const s = house();
    s.addItem({ type: 'sofa', x: 20, y: 20, rot: 0, w: 1, d: 1, h: 1, elev: 0 });
    expect(sideOfItem(computeRooms(s.level), s.level.items[0])).toBeNull();
  });
});
