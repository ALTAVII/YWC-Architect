import { autoDimensions } from '../autodims';
import { catalogEntry } from '../catalog';
import { elevationEntries } from '../elevation';
import { FLOORS, PAINTS } from '../materials';
import {
  Item,
  Opening,
  Photo,
  Section,
  Status,
  Wall,
  clampOpening,
  coincident,
  photoNumbers,
  statusOf,
  uid,
  wallDir,
  wallLength,
} from '../model';
import { SelItem, mirror, rotate90 } from '../ops';
import { Room, pointInPoly, roomAt, roomsOf, styleRoom } from '../rooms';
import { $, edit, esc, fmt, plan, store } from './ctx';
import { btns, button, field, positive, statusOptions } from './widgets';
import { openPhoto, photoGrid, pickPhotos, thumbOf } from './photos';
import { showElev, showSection } from './elev';
import { act, doDuplicate } from './clipboard';

// Panneau de propriétés de la sélection.
export const props = $('props');

export function renderProps(): void {
  props.replaceChildren();
  const selection = plan.selection;
  if (!selection.length) {
    props.innerHTML = '<p class="muted">Rien de sélectionné.</p>';
    if (store.doc.settings.autoDims !== 'none') {
      const info = document.createElement('p');
      info.className = 'muted small';
      info.textContent =
        'Les cotes automatiques suivent les murs. Pour en déplacer ou supprimer une, convertissez-les en cotes manuelles.';
      props.append(info, btns(button('Convertir en cotes manuelles', freezeAutoDims)));
    }
    return;
  }
  if (selection.length > 1) return multiProps(selection);
  const sel = selection[0];
  if (sel.kind === 'wall') {
    const w = store.wall(sel.id);
    if (w) wallProps(w);
  } else if (sel.kind === 'opening') {
    const o = store.opening(sel.id);
    if (o) openingProps(o);
  } else if (sel.kind === 'item') {
    const it = store.item(sel.id);
    if (it) itemProps(it);
  } else if (sel.kind === 'section') {
    const sec = store.section(sel.id);
    if (sec) sectionProps(sec);
  } else if (sel.kind === 'photo') {
    const ph = store.photo(sel.id);
    if (ph) photoProps(ph);
  } else if (sel.kind === 'dim') {
    const d = store.dimension(sel.id);
    if (d) {
      props.append(
        field('Longueur (m)', Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y), () => renderProps()),
        field('Décalage (m)', d.offset, (v) => {
          const n = parseFloat(v);
          if (isFinite(n)) edit(() => (d.offset = n));
        }),
        btns(button('Supprimer', () => plan.deleteSelection(), 'red')),
      );
    }
  } else {
    const r = roomsOf(store).find((x) => x.id === sel.id);
    if (r) roomProps(r);
  }
}

function multiProps(selection: SelItem[]): void {
  const walls = selection
    .filter((s) => s.kind === 'wall')
    .map((s) => store.wall(s.id)!)
    .filter(Boolean);
  const items = selection
    .filter((s) => s.kind === 'item')
    .map((s) => store.item(s.id)!)
    .filter(Boolean);
  const info = document.createElement('p');
  info.className = 'muted';
  const parts = [
    walls.length && `${walls.length} mur${walls.length > 1 ? 's' : ''}`,
    items.length && `${items.length} objet${items.length > 1 ? 's' : ''}`,
    selection.filter((s) => s.kind === 'dim').length && `${selection.filter((s) => s.kind === 'dim').length} cote(s)`,
    selection.filter((s) => s.kind === 'photo').length &&
      `${selection.filter((s) => s.kind === 'photo').length} photo(s)`,
  ].filter(Boolean);
  info.textContent = `${selection.length} éléments : ${parts.join(', ')}`;
  props.append(info);
  const phased = [...walls, ...items];
  if (phased.length) {
    const cur = new Set(phased.map(statusOf));
    props.append(
      field(
        'Phase',
        cur.size === 1 ? [...cur][0] : '',
        (v) => edit(() => phased.forEach((x) => (x.status = v as Status))),
        {
          select: cur.size === 1 ? statusOptions : [['', '— mixte —'], ...statusOptions],
        },
      ),
    );
  }
  if (walls.length) {
    props.append(
      field(
        'Épaisseur (m)',
        walls[0].thickness,
        (v) => {
          const n = positive(v, 0.02);
          if (n !== null) edit(() => walls.forEach((w) => (w.thickness = n)));
        },
        { step: 0.01 },
      ),
      field('Hauteur (m)', walls[0].height, (v) => {
        const n = positive(v, 0.1);
        if (n !== null) edit(() => walls.forEach((w) => (w.height = n)));
      }),
    );
  }
  props.append(transformButtons());
}

function transformButtons(): HTMLElement {
  return btns(
    button('Pivoter 90°', () => act((s) => rotate90(store, s))),
    button('Symétrie ↔', () => act((s) => mirror(store, s, 'x'))),
    button('Symétrie ↕', () => act((s) => mirror(store, s, 'y'))),
    button('Dupliquer', doDuplicate),
    button('Supprimer', () => plan.deleteSelection(), 'red'),
  );
}

function wallProps(w: Wall): void {
  props.append(
    field('Longueur (m)', wallLength(w), (v) => {
      const n = positive(v, 0.05);
      if (n === null) return renderProps();
      edit(() => {
        const d = wallDir(w);
        const nb = { x: w.a.x + d.x * n, y: w.a.y + d.y * n };
        coincident(store.level, w.b).forEach((r) => (r.wall[r.end] = { ...nb }));
        store.level.openings.forEach((o) => {
          const ow = store.wall(o.wallId);
          if (ow) clampOpening(ow, o);
        });
      });
    }),
    field(
      'Angle (°)',
      ((Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI + 360) % 360,
      (v) => {
        const deg = parseFloat(v);
        if (!isFinite(deg)) return renderProps();
        edit(() => {
          const rad = (deg * Math.PI) / 180;
          const L = wallLength(w);
          const round = (n: number) => Math.round(n * 1e4) / 1e4;
          const nb = { x: round(w.a.x + Math.cos(rad) * L), y: round(w.a.y + Math.sin(rad) * L) };
          coincident(store.level, w.b).forEach((r) => (r.wall[r.end] = { ...nb }));
        });
      },
      { step: 5 },
    ),
    field('Phase', statusOf(w), (v) => edit(() => (w.status = v as Status)), { select: statusOptions }),
    field(
      'Épaisseur (m)',
      w.thickness,
      (v) => {
        const n = positive(v, 0.02);
        if (n !== null) edit(() => (w.thickness = n));
      },
      { step: 0.01 },
    ),
    field('Hauteur (m)', w.height, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => (w.height = n));
    }),
    btns(
      button('Inverser le sens', () =>
        edit(() => {
          const L = wallLength(w);
          [w.a, w.b] = [w.b, w.a];
          store.level.openings.filter((o) => o.wallId === w.id).forEach((o) => (o.pos = L - o.pos));
        }),
      ),
      button('Dupliquer', doDuplicate),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

function openingProps(o: Opening): void {
  const w = store.wall(o.wallId);
  if (!w) return;
  props.append(
    field('Type', o.kind, (v) => edit(() => (o.kind = v as Opening['kind'])), {
      select: [
        ['door', 'Porte'],
        ['window', 'Fenêtre'],
      ],
    }),
    field('Largeur (m)', o.width, (v) => {
      const n = positive(v, 0.1);
      if (n !== null)
        edit(() => {
          o.width = n;
          clampOpening(w, o);
        });
    }),
    field('Hauteur (m)', o.height, (v) => {
      const n = positive(v, 0.1);
      if (n !== null) edit(() => (o.height = n));
    }),
    field('Allège (m)', o.sill, (v) => {
      const n = positive(v, 0);
      if (n !== null) edit(() => (o.sill = n));
    }),
    field('Position (m)', o.pos, (v) => {
      const n = positive(v, 0);
      if (n !== null)
        edit(() => {
          o.pos = n;
          clampOpening(w, o);
        });
    }),
    btns(button('Supprimer', () => plan.deleteSelection(), 'red')),
  );
}

function itemProps(it: Item): void {
  const e = catalogEntry(it.type);
  const title = document.createElement('p');
  title.innerHTML = `<strong>${esc(e.label)}</strong>`;
  props.append(
    title,
    field('Largeur (m)', it.w, (v) => {
      const n = positive(v, 0.02);
      if (n !== null) edit(() => (it.w = n));
    }),
    field('Profondeur (m)', it.d, (v) => {
      const n = positive(v, 0.02);
      if (n !== null) edit(() => (it.d = n));
    }),
    field('Hauteur (m)', it.h, (v) => {
      const n = positive(v, 0.01);
      if (n !== null) edit(() => (it.h = n));
    }),
    field('Hauteur de pose (m)', it.elev, (v) => {
      const n = positive(v, 0);
      if (n !== null) edit(() => (it.elev = n));
    }),
    field(
      'Rotation (°)',
      it.rot,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n)) edit(() => (it.rot = ((n % 360) + 360) % 360));
      },
      { step: 15 },
    ),
    field('Phase', statusOf(it), (v) => edit(() => (it.status = v as Status)), { select: statusOptions }),
    field('Couleur', it.color ?? e.color, (v) => edit(() => (it.color = v)), { color: true }),
    transformButtons(),
  );
}

function roomProps(r: Room): void {
  const row = (k: string, v: string) => `<div class="stat"><span>${k}</span><span>${v}</span></div>`;
  props.append(
    field('Nom', r.name, (v) => edit(() => styleRoom(store, r, { name: v })), { text: true }),
    field('Sol', r.style?.floor ?? '', (v) => edit(() => styleRoom(store, r, { floor: v || undefined })), {
      select: [['', '— non défini —'], ...FLOORS.map((f) => [f.id, f.label])],
    }),
  );
  const paintLabel = document.createElement('p');
  paintLabel.className = 'muted small';
  paintLabel.textContent = 'Peinture des murs (3D)';
  const sw = document.createElement('div');
  sw.className = 'swatches';
  for (const [c, name] of PAINTS) {
    const b = button('', () => edit(() => styleRoom(store, r, { wallColor: c })));
    b.style.background = c;
    b.title = name;
    if (r.style?.wallColor === c) b.classList.add('active');
    sw.append(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.title = 'Autre couleur';
  custom.value = r.style?.wallColor ?? '#e9e6df';
  custom.addEventListener('change', () => edit(() => styleRoom(store, r, { wallColor: custom.value })));
  sw.append(custom);
  const info = document.createElement('div');
  info.innerHTML =
    row('Surface au sol', `${fmt(r.area)} m²`) +
    row('Périmètre', `${fmt(r.perimeter)} m`) +
    row('Surface des murs', `${fmt(r.wallArea)} m²`);
  const rooms = roomsOf(store);
  const ri = rooms.findIndex((x) => x.id === r.id);
  const mine = store.level.photos.filter((ph) => roomAt(rooms, ph.p) === r);
  const ph = document.createElement('h4');
  ph.textContent = mine.length ? `Photos (${mine.length})` : 'Photos';
  props.append(
    paintLabel,
    sw,
    info,
    btns(
      button('Élévations des murs', () => {
        const e = elevationEntries(store.doc, store.level, rooms).find((x) => x.room === ri);
        if (!e) return;
        showElev(e.target);
      }),
    ),
    ph,
  );
  if (mine.length) props.append(photoGrid(mine));
  props.append(
    btns(
      button('Ajouter des photos…', () => {
        // repère placé sous le nom de la pièce
        const p = { x: r.label.x, y: r.label.y + 0.6 };
        pickPhotos({ kind: 'add', at: pointInPoly(p, r.inner) ? p : { ...r.label } });
      }),
    ),
  );
}

function sectionProps(sec: Section): void {
  const title = document.createElement('p');
  title.innerHTML = `<strong>Coupe ${esc(sec.name)}-${esc(sec.name)}</strong>`;
  const info = document.createElement('p');
  info.className = 'muted small';
  info.textContent = `Trait de ${fmt(Math.hypot(sec.b.x - sec.a.x, sec.b.y - sec.a.y))} m, commun à tous les niveaux ; on regarde dans le sens des flèches.`;
  props.append(
    title,
    info,
    field('Nom', sec.name, (v) => v.trim() && edit(() => (sec.name = v.trim().slice(0, 3).toUpperCase())), {
      text: true,
    }),
    btns(
      button('Voir la coupe', () => showSection(sec.id)),
      button('Inverser le sens', () => edit(() => ([sec.a, sec.b] = [sec.b, sec.a]))),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

function photoProps(ph: Photo): void {
  const nums = photoNumbers(store.doc);
  const rooms = roomsOf(store);
  const r = roomAt(rooms, ph.p);
  const title = document.createElement('p');
  title.innerHTML = `<strong>Photo ${nums.get(ph.id) ?? ''}</strong>${r ? ` — ${esc(r.name || `Pièce ${rooms.indexOf(r) + 1}`)}` : ''}`;
  const img = document.createElement('img');
  img.className = 'photo-preview';
  img.alt = '';
  img.title = 'Agrandir';
  const t = thumbOf(ph.imageId);
  if (t) img.src = t;
  img.addEventListener('click', () => openPhoto(ph.id));
  const capLabel = document.createElement('span');
  capLabel.className = 'muted small';
  capLabel.textContent = 'Légende (constat, défaut, travaux prévus…)';
  const cap = document.createElement('textarea');
  cap.value = ph.caption;
  cap.addEventListener('change', () => edit(() => (ph.caption = cap.value.trim())));
  props.append(
    title,
    img,
    capLabel,
    cap,
    field('Date de prise de vue', ph.date ?? '', (v) => edit(() => (ph.date = v || undefined)), { date: true }),
    field(
      'Direction (°)',
      ph.dir ?? '',
      (v) => {
        const n = parseFloat(v);
        edit(() => (ph.dir = isFinite(n) ? ((n % 360) + 360) % 360 : undefined));
      },
      { step: 15 },
    ),
    btns(
      button('Agrandir', () => openPhoto(ph.id)),
      button('Remplacer…', () => pickPhotos({ kind: 'replace', id: ph.id }, false)),
      button('Supprimer', () => plan.deleteSelection(), 'red'),
    ),
  );
}

/** Convertit les cotes automatiques du niveau en cotes manuelles (modifiables une à une). */
function freezeAutoDims(): void {
  const level = store.level;
  const res = autoDimensions(level, roomsOf(store), store.doc.settings.autoDims);
  edit(() => {
    level.dimensions.push(...res.dims.map((d) => ({ ...d, id: uid(), a: { ...d.a }, b: { ...d.b } })));
    store.doc.settings.autoDims = 'none';
  });
}
