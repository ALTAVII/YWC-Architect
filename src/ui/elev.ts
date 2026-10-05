import { toast } from './toast';
import {
  ElevDrawing,
  ElevEntry,
  ElevTarget,
  buildDrawing,
  elevationEntries,
  facadeDrawing,
  findEntry,
  sectionDrawing,
  sideOfItem,
  wallElevation,
} from '../elevation';
import { ElevPane } from '../elevpane';
import { exportPdf } from '../pdf';
import { roomsFor, roomsOf } from '../rooms';
import { $, download, plan, store } from './ctx';
import { getView, onViewChange, setView } from './layout';

// Volet des élévations des pièces, coupes et façades.
const elevPane = new ElevPane($<HTMLCanvasElement>('elev'));
const elevSel = $<HTMLSelectElement>('elev-target');
let elevTarget: ElevTarget | null = null;
let elevEntries: ElevEntry[] = [];
let elevCurrent: ElevEntry | undefined;
let elevSig = '';

export function refreshElev(): void {
  if (getView() !== 'elev') {
    if (plan.focus) {
      plan.focus = null;
      plan.invalidate();
    }
    return;
  }
  const level = store.level;
  const rooms = roomsOf(store);
  elevEntries = elevationEntries(store.doc, level, rooms);
  elevCurrent = findEntry(elevEntries, elevTarget, rooms) ?? elevEntries[0];
  elevTarget = elevCurrent?.target ?? null;
  const sig = elevEntries.map((e) => `${e.key}|${e.label}|${e.group}`).join('/');
  if (sig !== elevSig) {
    elevSig = sig;
    elevSel.replaceChildren();
    let group: HTMLOptGroupElement | null = null;
    let gkey = '';
    for (const e of elevEntries) {
      const k = e.room !== undefined ? `r${e.room}` : e.group;
      if (!group || k !== gkey) {
        group = document.createElement('optgroup');
        group.label = e.group;
        gkey = k;
        elevSel.append(group);
      }
      group.append(new Option(e.label, e.key));
    }
  }
  elevSel.value = elevCurrent?.key ?? '';
  elevSel.disabled = !elevEntries.length;
  const i = elevCurrent ? elevEntries.indexOf(elevCurrent) : -1;
  $<HTMLButtonElement>('elev-prev').disabled = i <= 0;
  $<HTMLButtonElement>('elev-next').disabled = i < 0 || i >= elevEntries.length - 1;
  const d = elevCurrent ? buildDrawing(store.doc, elevCurrent, level, rooms, (l) => roomsFor(l, store.version)) : null;
  elevPane.set(d);
  $('elev-empty').hidden = !!d;
  const pdf = $<HTMLButtonElement>('elev-pdf');
  pdf.disabled = !d;
  pdf.textContent =
    elevCurrent?.room !== undefined
      ? 'PDF de la pièce'
      : elevCurrent?.target.kind === 'facade'
        ? 'PDF des façades'
        : 'PDF des coupes';
  $<HTMLButtonElement>('elev-png').disabled = !d;
  plan.focus = d?.focus && (!d.focus.levelId || d.focus.levelId === level.id) ? d.focus : null;
  plan.invalidate();
}

/** Le volet suit la sélection : pièce, mur, ouverture, meuble ou coupe. */
export function followSelection(): void {
  if (getView() !== 'elev') return;
  const sel = plan.sel;
  if (!sel) return;
  const rooms = roomsOf(store);
  const entries = elevationEntries(store.doc, store.level, rooms);
  const cur = findEntry(entries, elevTarget, rooms);
  let pick: ElevEntry | undefined;
  if (sel.kind === 'section') pick = entries.find((e) => e.key === `section:${sel.id}`);
  else if (sel.kind === 'room') {
    const ri = rooms.findIndex((r) => r.id === sel.id);
    pick = cur?.room === ri ? cur : entries.find((e) => e.room === ri);
  } else if (sel.kind === 'wall' || sel.kind === 'opening') {
    const wid = sel.kind === 'wall' ? sel.id : store.opening(sel.id)?.wallId;
    const cands = entries.filter(
      (e) => e.room !== undefined && wid && rooms[e.room].sides[e.side!].wallIds.includes(wid),
    );
    pick = cands.find((e) => e.room === cur?.room) ?? cands[0];
  } else if (sel.kind === 'item') {
    const it = store.item(sel.id);
    const m = it && sideOfItem(rooms, it);
    if (m) pick = entries.find((e) => e.room === m.room && e.side === m.side);
  }
  if (pick && pick.key !== cur?.key) {
    elevTarget = pick.target;
    refreshElev();
  }
}

/** Affiche cette vue dans le volet (l'ouvre si besoin). */
export function showElev(target: ElevTarget): void {
  elevTarget = target;
  if (getView() === 'elev') refreshElev();
  else setView('elev');
}

export const showSection = (id: string): void => showElev({ kind: 'section', id });
const stepElev = (d: number) => {
  const i = elevCurrent ? elevEntries.indexOf(elevCurrent) : -1;
  const e = elevEntries[i + d];
  if (!e) return;
  elevTarget = e.target;
  refreshElev();
};
const slug = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'vue';

export function initElev(): void {
  onViewChange(refreshElev);
  plan.onSection = (s) => showSection(s.id);
  elevSel.addEventListener('change', () => {
    elevTarget = elevEntries.find((e) => e.key === elevSel.value)?.target ?? null;
    refreshElev();
  });
  $('elev-prev').addEventListener('click', () => stepElev(-1));
  $('elev-next').addEventListener('click', () => stepElev(1));
  $('elev-new').addEventListener('click', () => plan.setTool('section'));
  $('elev-png').addEventListener('click', () => {
    const d = elevPane.drawing;
    if (d) download(`${slug(d.title)}.png`, elevPane.png());
  });
  $('elev-pdf').addEventListener('click', async () => {
    const e = elevCurrent;
    if (!e) return;
    const level = store.level;
    const rooms = roomsOf(store);
    let views: ElevDrawing[] = [];
    let title: string;
    if (e.room !== undefined) {
      const r = rooms[e.room];
      views = r.sides
        .map((_, si) => wallElevation(store.doc, level, rooms, e.room!, si))
        .filter((d): d is ElevDrawing => !!d);
      title = `Élévations — ${r.name || `Pièce ${e.room + 1}`}`;
    } else if (e.target.kind === 'facade') {
      views = [0, 1, 2, 3]
        .map((i) => facadeDrawing(store.doc, i, level.id, (l) => roomsFor(l, store.version)))
        .filter((d): d is ElevDrawing => !!d);
      title = 'Façades';
    } else {
      views = store.doc.sections.map((s) => sectionDrawing(store.doc, s, (l) => roomsFor(l, store.version)));
      title = 'Coupes';
    }
    const err = await exportPdf([], {
      title,
      north: store.doc.settings.north,
      levelNames: false,
      scale: 0,
      format: 'a4',
      dims: 'walls',
      views: [{ title, drawings: views }],
    });
    if (err) toast(err, 'error');
  });
}
