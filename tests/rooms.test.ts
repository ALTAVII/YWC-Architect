import { describe, expect, it } from 'vitest';
import { newLevel, type Level } from '../src/model';
import { computeRooms, pointInPoly, signedArea } from '../src/rooms';
import { autoDimensions } from '../src/autodims';

const box = (w: number, h: number, x0 = 0): Level => {
  const l = newLevel('t', 0);
  const c = [
    { x: x0, y: 0 },
    { x: x0 + w, y: 0 },
    { x: x0 + w, y: h },
    { x: x0, y: h },
  ];
  c.forEach((a, i) => l.walls.push({ id: `w${x0}-${i}`, a, b: c[(i + 1) % 4], thickness: 0.2, height: 2.5 }));
  return l;
};

describe('géométrie', () => {
  it('aire signée et point dans un polygone', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ];
    expect(Math.abs(signedArea(sq))).toBe(4);
    expect(pointInPoly({ x: 1, y: 1 }, sq)).toBe(true);
    expect(pointInPoly({ x: 3, y: 1 }, sq)).toBe(false);
  });
});

describe('computeRooms', () => {
  it('rien sans murs fermés', () => {
    const l = newLevel('t', 0);
    l.walls.push({ id: 'a', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, thickness: 0.2, height: 2.5 });
    expect(computeRooms(l)).toEqual([]);
  });

  it('détecte une pièce rectangulaire', () => {
    const rooms = computeRooms(box(4, 3));
    expect(rooms).toHaveLength(1);
  });

  it('détecte deux pièces séparées', () => {
    const l = box(3, 3);
    l.walls.push(...box(3, 3, 10).walls);
    expect(computeRooms(l)).toHaveLength(2);
  });
});

describe('autoDimensions', () => {
  it('ne produit aucune cote en mode « none »', () => {
    const l = box(4, 3);
    expect(autoDimensions(l, computeRooms(l), 'none').dims).toEqual([]);
  });

  it('produit des cotes pour une pièce en mode « all »', () => {
    const l = box(4, 3);
    const r = autoDimensions(l, computeRooms(l), 'all');
    expect(r.dims.length).toBeGreaterThan(0);
    expect(r.covered.size).toBeGreaterThan(0);
  });
});
