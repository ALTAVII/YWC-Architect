// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/model';
import { Plan2D } from '../src/plan2d';
import { roomsOf } from '../src/rooms';

// ---------- environnement : un canevas 1000×800 sans dessin réel ----------
// Au départ l'échelle est de 60 px/m et l'origine au centre (500, 400) : le monde (x, y) m est au pixel (500+60x, 400+60y).

const noop: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : noop),
  apply: () => noop,
  set: () => true,
});

class FakeResizeObserver {
  observe() {}
  disconnect() {}
}

let canvas: HTMLCanvasElement;
let store: Store;
let plan: Plan2D;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  canvas = document.createElement('canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: 1000 });
  Object.defineProperty(canvas, 'clientHeight', { value: 800 });
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0 }) as DOMRect;
  canvas.getContext = (() => noop) as unknown as typeof canvas.getContext;
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  store = new Store();
  plan = new Plan2D(canvas, store);
});

const px = (w: number) => 500 + w * 60;
const py = (w: number) => 400 + w * 60;

function pointer(type: string, x: number, y: number, init: MouseEventInit = {}): void {
  const e = new MouseEvent(type, { clientX: px(x), clientY: py(y), bubbles: true, button: 0, ...init });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  canvas.dispatchEvent(e);
}
const click = (x: number, y: number, init: MouseEventInit = {}) => {
  pointer('pointermove', x, y, init);
  pointer('pointerdown', x, y, init);
  pointer('pointerup', x, y, init);
};
const key = (k: string, init: KeyboardEventInit = {}) => plan.key(new KeyboardEvent('keydown', { key: k, ...init }));
const finishChain = () => canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

function drawRoom(w = 4, h = 3): void {
  plan.setTool('wall');
  for (const [x, y] of [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
    [0, 0],
  ])
    click(x, y);
  plan.setTool('select');
}

describe('outil Mur', () => {
  it('trace un rectangle fermé et détecte la pièce', () => {
    drawRoom();
    const walls = store.level.walls;
    expect(walls).toHaveLength(4);
    expect(walls[0].a).toEqual({ x: 0, y: 0 });
    expect(walls[0].b).toEqual({ x: 4, y: 0 });
    expect(roomsOf(store)).toHaveLength(1);
  });

  it('la chaîne se termine quand un mur rejoint un angle où deux murs se touchent déjà', () => {
    plan.setTool('wall');
    click(0, 0);
    click(4, 0);
    click(4, 3);
    finishChain();
    click(0, 3);
    click(4, 0); // 3e mur sur ce point : fin de chaîne
    expect(store.level.walls).toHaveLength(3);
    click(10, 10); // nouveau départ, pas un mur de plus
    expect(store.level.walls).toHaveLength(3);
  });

  it('accroche à la grille de 5 cm', () => {
    plan.setTool('wall');
    click(0, 0);
    click(1.04, 0.96);
    expect(store.level.walls[0].b).toEqual({ x: 1.05, y: 0.95 });
  });

  it('sans magnétisme, garde la position (arrondie au mm)', () => {
    plan.magnet = false;
    plan.setTool('wall');
    click(0, 0);
    click(1.013, 0.987);
    expect(store.level.walls[0].b).toEqual({ x: 1.013, y: 0.987 });
  });

  it("s'accroche à l'extrémité d'un mur voisin (moins de 20 cm)", () => {
    plan.setTool('wall');
    click(0, 0);
    click(4, 0);
    finishChain();
    click(4.1, 2.03);
    click(4.1, 0.05);
    const w = store.level.walls[1];
    expect(w.b).toEqual({ x: 4, y: 0 });
  });

  it("Maj force l'angle droit", () => {
    plan.setTool('wall');
    click(0, 0);
    click(3, 0.4, { shiftKey: true });
    expect(store.level.walls[0].b).toEqual({ x: 3, y: 0 });
  });

  it('une longueur tapée au clavier (en cm) pose le mur dans la direction du curseur', () => {
    plan.setTool('wall');
    click(0, 0);
    pointer('pointermove', 2, 0);
    for (const k of ['2', '5', '0']) key(k);
    key('Enter');
    const w = store.level.walls[0];
    expect(w.a).toEqual({ x: 0, y: 0 });
    expect(w.b.x).toBeCloseTo(2.5, 6);
    expect(w.b.y).toBeCloseTo(0, 6);
  });

  it('ignore un second clic sur le même point', () => {
    plan.setTool('wall');
    click(1, 1);
    click(1, 1);
    expect(store.level.walls).toHaveLength(0);
  });
});

describe('portes, fenêtres, objets', () => {
  it('pose une porte sur le mur le plus proche', () => {
    drawRoom();
    plan.setTool('door');
    click(2, 0.05);
    const o = store.level.openings[0];
    expect(o.kind).toBe('door');
    expect(o.wallId).toBe(store.level.walls[0].id);
    expect(o.pos).toBeCloseTo(2, 1);
    expect(plan.selection).toEqual([{ kind: 'opening', id: o.id }]);
  });

  it('ne pose rien loin des murs', () => {
    drawRoom();
    plan.setTool('window');
    click(2, 1.5);
    expect(store.level.openings).toHaveLength(0);
  });

  it('pose un meuble du catalogue', () => {
    plan.setItemType('sofa');
    plan.setTool('item');
    click(1, 1);
    expect(store.level.items).toHaveLength(1);
    expect(store.level.items[0].type).toBe('sofa');
  });
});

describe('sélection', () => {
  beforeEach(() => drawRoom());

  it('un clic sur un mur le sélectionne, un clic dans le vide désélectionne', () => {
    click(2, 0);
    expect(plan.selection).toEqual([{ kind: 'wall', id: store.level.walls[0].id }]);
    click(10, 10);
    expect(plan.selection).toEqual([]);
  });

  it('un rectangle de sélection prend les murs entièrement inclus', () => {
    pointer('pointermove', -1, -1);
    pointer('pointerdown', -1, -1);
    pointer('pointermove', 5, 4);
    pointer('pointerup', 5, 4);
    expect(plan.selection.filter((s) => s.kind === 'wall')).toHaveLength(4);
  });

  it('Maj + clic ajoute puis retire un élément', () => {
    click(2, 0);
    click(4, 1.5, { shiftKey: true });
    expect(plan.selection).toHaveLength(2);
    click(4, 1.5, { shiftKey: true });
    expect(plan.selection).toHaveLength(1);
  });

  it('selectAll prend tout le niveau', () => {
    plan.selectAll();
    expect(plan.selection.length).toBeGreaterThanOrEqual(4);
  });

  it("survol : l'élément sous la souris est repéré, plus rien hors des éléments", () => {
    pointer('pointermove', 2, 0);
    expect(plan.hover).toEqual({ kind: 'wall', id: store.level.walls[0].id });
    pointer('pointermove', 20, 20);
    expect(plan.hover).toBeNull();
  });

  it('la sélection suit le document : un mur supprimé est désélectionné', () => {
    click(2, 0);
    store.checkpoint();
    store.removeWall(store.level.walls[0].id);
    store.emit();
    expect(plan.selection).toEqual([]);
  });
});

describe('modifications', () => {
  beforeEach(() => drawRoom());

  it('Suppr efface la sélection, et on peut annuler', () => {
    click(2, 0);
    expect(key('Delete')).toBe(true);
    expect(store.level.walls).toHaveLength(3);
    store.undo();
    expect(store.level.walls).toHaveLength(4);
  });

  it('la gomme efface le mur cliqué', () => {
    plan.setTool('erase');
    click(2, 0);
    expect(store.level.walls).toHaveLength(3);
  });

  it("les flèches décalent la sélection d'un pas de grille, Maj de dix", () => {
    click(2, 0);
    const before = { ...store.level.walls[0].a };
    key('ArrowRight');
    expect(store.level.walls[0].a.x).toBeCloseTo(before.x + 0.05, 6);
    key('ArrowDown', { shiftKey: true });
    expect(store.level.walls[0].a.y).toBeCloseTo(before.y + 0.5, 6);
  });

  it('glisser une extrémité déplace les murs raccordés', () => {
    click(2, 0); // sélectionne le mur du haut : ses extrémités deviennent saisissables
    pointer('pointermove', 4, 0);
    pointer('pointerdown', 4, 0);
    pointer('pointermove', 5, 0);
    pointer('pointerup', 5, 0);
    const ends = store.level.walls.flatMap((w) => [w.a, w.b]).filter((p) => p.x === 5 && p.y === 0);
    expect(ends).toHaveLength(2);
  });

  it("Échap quitte l'outil, puis désélectionne", () => {
    plan.setTool('wall');
    key('Escape');
    expect(plan.tool).toBe('select');
    click(2, 0);
    key('Escape');
    expect(plan.selection).toEqual([]);
  });
});

describe('cotes et coupes', () => {
  it('pose une cote en 3 clics', () => {
    drawRoom();
    plan.setTool('dimension');
    click(0, 0);
    click(4, 0);
    click(2, -1);
    expect(store.level.dimensions).toHaveLength(1);
    expect(store.level.dimensions[0].offset).not.toBe(0);
  });

  it("trace une ligne de coupe en 3 clics et prévient l'appelant", () => {
    const onSection = vi.fn();
    plan.onSection = onSection;
    plan.setTool('section');
    click(-1, 1.5);
    click(5, 1.5);
    click(2, 3);
    expect(store.doc.sections).toHaveLength(1);
    expect(onSection).toHaveBeenCalledTimes(1);
    expect(plan.tool).toBe('select');
  });
});
