import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, FormatError, normalize, Store, wallLength } from '../src/model';

describe('normalize', () => {
  it('crée un rez-de-chaussée par défaut pour des données vides ou absurdes', () => {
    for (const raw of [undefined, null, 42, 'x', [], {}]) {
      const p = normalize(raw);
      expect(p.levels).toHaveLength(1);
      expect(p.levels[0].walls).toEqual([]);
    }
  });

  it("migre l'ancien format à un seul plan", () => {
    const p = normalize({ walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 3, y: 4 } }] });
    expect(p.levels).toHaveLength(1);
    expect(wallLength(p.levels[0].walls[0])).toBe(5);
    expect(p.levels[0].walls[0].thickness).toBeGreaterThan(0);
  });

  it('écarte les entrées invalides au lieu de planter', () => {
    const p = normalize({
      levels: [
        {
          walls: [{ id: 'ok', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, { id: 'ko', a: { x: 'a' }, b: null }, 7, null],
          openings: [
            { wallId: 'ok', kind: 'door', pos: 0.5 },
            { wallId: 'disparu', kind: 'door', pos: 0.5 },
            { wallId: 'ok', kind: 'portail' },
          ],
          items: [
            { type: 'lit', x: 1, y: 2 },
            { type: 'lit', x: NaN, y: 2 },
          ],
        },
      ],
      sections: [{ a: { x: 0, y: 0 } }],
      shots: [{ imageId: 'i', pos: [1, 2], target: [0, 0, 0] }],
    });
    const l = p.levels[0];
    expect(l.walls.map((w) => w.id)).toEqual(['ok']);
    expect(l.openings).toHaveLength(1);
    expect(l.items).toHaveLength(1);
    expect(p.sections).toEqual([]);
    expect(p.shots).toEqual([]);
  });

  it('corrige les réglages mal typés', () => {
    const p = normalize({ settings: { north: 'nord', render: 'bizarre', autoDims: 'tout', hour: 10 } });
    expect(p.settings.north).toBe(0);
    expect(p.settings.render).toBe('phases');
    expect(p.settings.autoDims).toBe('none');
    expect(p.settings.hour).toBe(10);
  });
});

describe('Store', () => {
  it('annule et rétablit', () => {
    const s = new Store();
    s.checkpoint();
    s.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    expect(s.level.walls).toHaveLength(1);
    s.undo();
    expect(s.level.walls).toHaveLength(0);
    s.redo();
    expect(s.level.walls).toHaveLength(1);
  });

  it('émet avec une version croissante', () => {
    const s = new Store();
    const v = s.version;
    s.emit();
    expect(s.version).toBe(v + 1);
  });

  it('ne sérialise que les images utilisées et relit le résultat', () => {
    const s = new Store();
    s.images = { used: 'data:image/png;base64,AA', unused: 'data:image/png;base64,BB' };
    s.level.background = { imageId: 'used', x: 0, y: 0, mpp: 0.01, pw: 10, ph: 10, opacity: 0.5 };
    const raw = JSON.parse(s.serialize());
    expect(Object.keys(raw.images)).toEqual(['used']);
    expect(normalize(raw).levels[0].background?.imageId).toBe('used');
  });
});

describe('version du format', () => {
  it('écrit la version à la sauvegarde et la relit', () => {
    const s = new Store();
    const raw = JSON.parse(s.serialize());
    expect(raw.version).toBe(FORMAT_VERSION);
    expect(() => normalize(raw)).not.toThrow();
  });

  it('refuse un fichier plus récent sans toucher au document', () => {
    const s = new Store();
    s.addWall({ x: 0, y: 0 }, { x: 1, y: 0 });
    expect(() => s.load({ version: FORMAT_VERSION + 1, levels: [] })).toThrow(FormatError);
    expect(s.level.walls).toHaveLength(1);
    expect(s.canUndo).toBe(false);
  });

  it('accepte les fichiers sans numéro de version', () => {
    expect(normalize({ levels: [{ name: 'RDC' }] }).levels[0].name).toBe('RDC');
  });
});

describe("historique d'annulation par morceaux", () => {
  it('restaure exactement le document (ordre des clés compris) sur plusieurs niveaux', () => {
    const s = new Store();
    s.addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
    s.addLevel('Étage');
    const before = JSON.stringify(s.doc);
    s.checkpoint();
    s.addWall({ x: 0, y: 0 }, { x: 0, y: 2 });
    s.checkpoint();
    s.doc.settings.north = 90;
    s.undo();
    s.undo();
    expect(JSON.stringify(s.doc)).toBe(before);
    s.redo();
    s.redo();
    expect(s.doc.settings.north).toBe(90);
    expect(s.doc.levels.flatMap((l) => l.walls)).toHaveLength(2);
  });

  it('garde 100 niveaux au plus', () => {
    const s = new Store();
    for (let i = 0; i < 150; i++) {
      s.checkpoint();
      s.addWall({ x: i, y: 0 }, { x: i, y: 1 });
    }
    let n = 0;
    while (s.canUndo) {
      s.undo();
      n++;
    }
    expect(n).toBe(100);
  });
});
