import type { jsPDF } from 'jspdf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// jsPDF crée ses méthodes par instance et sa version Node n'a pas de save() (téléchargement du navigateur) :
// on le remplace pour récupérer le document et le nom de fichier.
const saved: { doc: jsPDF; name: string }[] = vi.hoisted(() => []);
vi.mock('jspdf', async (orig) => {
  const mod = await orig<typeof import('jspdf')>();
  class Capturing extends mod.jsPDF {
    constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
      super(...args);
      (this as unknown as { save: (n?: string) => unknown }).save = (name?: string) => {
        saved.push({ doc: this, name: name ?? '' });
        return this;
      };
    }
  }
  return { ...mod, jsPDF: Capturing };
});

import { Store } from '../src/model';
import { PdfOptions, PdfPage, SCALES, autoScale, exportPdf } from '../src/pdf';
import { computeRooms } from '../src/rooms';

function room(w: number, h: number): Store {
  const s = new Store();
  const c = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  c.forEach((a, i) => s.addWall(a, c[(i + 1) % 4]));
  return s;
}
const pageOf = (s: Store): PdfPage => ({ level: s.level, rooms: computeRooms(s.level) });

const OPTS: PdfOptions = { title: 'Test', north: 0, levelNames: false, scale: 0, format: 'a4', dims: 'walls' };

describe('autoScale', () => {
  it("retourne null quand il n'y a rien à dessiner", () => {
    expect(autoScale([pageOf(new Store())], 'a4')).toBeNull();
    expect(autoScale([], 'a4')).toBeNull();
  });

  it('choisit une échelle normalisée', () => {
    const s = autoScale([pageOf(room(4, 3))], 'a4');
    expect(SCALES).toContain(s);
  });

  it('un plus grand bâtiment donne une échelle plus petite (dénominateur plus grand)', () => {
    const small = autoScale([pageOf(room(4, 3))], 'a4')!;
    const big = autoScale([pageOf(room(20, 15))], 'a4')!;
    expect(big).toBeGreaterThan(small);
  });

  it("A3 permet une échelle au moins aussi grande qu'A4", () => {
    const p = [pageOf(room(12, 8))];
    expect(autoScale(p, 'a3')!).toBeLessThanOrEqual(autoScale(p, 'a4')!);
  });

  it('retourne null si le plan ne tient pas, même à 1/500', () => {
    expect(autoScale([pageOf(room(400, 300))], 'a4')).toBeNull();
  });

  it('le dessin choisi tient dans la page (mm de papier)', () => {
    const p = [pageOf(room(9, 6))];
    const s = autoScale(p, 'a4')!;
    expect((9.2 * 1000) / s).toBeLessThan(297);
    expect((6.2 * 1000) / s).toBeLessThan(210);
  });
});

describe('exportPdf', () => {
  beforeEach(() => {
    saved.length = 0;
  });
  const capture = () => saved;

  it('signale « Rien à exporter » sans page ni vue', async () => {
    capture();
    expect(await exportPdf([], OPTS)).toBe('Rien à exporter.');
  });

  it('signale un plan vide', async () => {
    capture();
    expect(await exportPdf([pageOf(new Store())], OPTS)).toBe('Le plan est vide.');
  });

  it("refuse un plan trop grand pour l'échelle demandée, en donnant les tailles", async () => {
    capture();
    const err = await exportPdf([pageOf(room(20, 15))], { ...OPTS, scale: 10 });
    expect(err).toMatch(/ne tient pas au 1\/10 sur A4/);
  });

  it('refuse un plan trop grand pour le format en automatique', async () => {
    capture();
    expect(await exportPdf([pageOf(room(400, 300))], OPTS)).toMatch(/trop grand/);
  });

  it('produit une page au nom nettoyé', async () => {
    const saved = capture();
    const err = await exportPdf([pageOf(room(4, 3))], { ...OPTS, title: 'Maison / Dupont : plan' });
    expect(err).toBeNull();
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Maison-Dupont-plan.pdf');
    expect(saved[0].doc.getNumberOfPages()).toBe(1);
  });

  it('une page par niveau', async () => {
    const saved = capture();
    const a = room(4, 3);
    const b = room(5, 4);
    expect(await exportPdf([pageOf(a), pageOf(b)], { ...OPTS, levelNames: true })).toBeNull();
    expect(saved[0].doc.getNumberOfPages()).toBe(2);
  });

  it('utilise « plan » quand le titre est vide ou sans caractère valable', async () => {
    const saved = capture();
    await exportPdf([pageOf(room(4, 3))], { ...OPTS, title: '' });
    await exportPdf([pageOf(room(4, 3))], { ...OPTS, title: '///' });
    expect(saved.map((x) => x.name)).toEqual(['plan.pdf', 'plan.pdf']);
  });
});
