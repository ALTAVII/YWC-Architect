import { toast } from './toast';
import { ElevDrawing, facadeDrawing, furnishedSides, sectionDrawing, wallElevation } from '../elevation';
import { Level, photoNumbers, sortedLevels } from '../model';
import { PdfDims, PdfPhoto, SCALES, ViewGroup, autoScale, exportPdf } from '../pdf';
import { loadImage } from '../photos';
import { roomAt, roomsFor } from '../rooms';
import { $, store } from './ctx';

// Boîte de dialogue d'export PDF : plans, élévations, coupes, photos et vues 3D mémorisées.
const pdfDlg = $<HTMLDialogElement>('pdfdlg');
const pdfScale = $<HTMLSelectElement>('pdf-scale');
const pdfFormat = $<HTMLSelectElement>('pdf-format');
const pdfLevels = $<HTMLSelectElement>('pdf-levels');
const pdfError = $('pdf-error');
const pdfDims = $<HTMLSelectElement>('pdf-dims');
const pdfPhotos = $<HTMLInputElement>('pdf-photos');
const pdfShots = $<HTMLInputElement>('pdf-shots');

const pdfPageLevels = () =>
  pdfLevels.value === 'all' ? sortedLevels(store.doc).filter((l) => l.walls.length || l.items.length) : [store.level];
const pdfPages = () => pdfPageLevels().map((level) => ({ level, rooms: roomsFor(level, store.version) }));

function fillScales(): void {
  const auto = autoScale(pdfPages(), pdfFormat.value as 'a4' | 'a3', pdfDims.value as PdfDims, pdfPhotos.checked);
  const keep = pdfScale.value;
  pdfScale.replaceChildren(new Option(auto ? `Auto (1/${auto})` : 'Auto (trop grand)', '0'));
  for (const s of SCALES) pdfScale.add(new Option(`1/${s}`, String(s)));
  pdfScale.value = keep && Array.from(pdfScale.options).some((o) => o.value === keep) ? keep : '0';
}
/** Photos des niveaux exportés, décodées pour connaître leurs proportions. */
async function reportPhotos(levels: Level[]): Promise<PdfPhoto[]> {
  const nums = photoNumbers(store.doc);
  const out: PdfPhoto[] = [];
  for (const level of levels) {
    const rooms = roomsFor(level, store.version);
    for (const ph of level.photos) {
      const src = store.images[ph.imageId];
      if (!src) continue;
      try {
        const img = await loadImage(src);
        const r = roomAt(rooms, ph.p);
        const room = r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : 'Hors pièce';
        const place = store.doc.levels.length > 1 ? `${room} (${level.name})` : room;
        out.push({
          num: nums.get(ph.id) ?? 0,
          dataUrl: src,
          w: img.naturalWidth,
          h: img.naturalHeight,
          place,
          caption: ph.caption,
          date: ph.date,
        });
      } catch {
        /* image illisible : ignorée */
      }
    }
  }
  return out.sort((a, b) => a.num - b.num);
}

/** Vues 3D mémorisées, décodées pour connaître leurs proportions. */
async function reportShots(): Promise<PdfPhoto[]> {
  const out: PdfPhoto[] = [];
  for (const [i, x] of store.doc.shots.entries()) {
    const src = store.images[x.imageId];
    if (!src) continue;
    try {
      const img = await loadImage(src);
      const level = store.doc.levels.find((l) => l.id === x.levelId);
      const place = store.doc.levels.length > 1 && level ? `${x.name} (${level.name})` : x.name;
      out.push({
        num: i + 1,
        dataUrl: src,
        w: img.naturalWidth,
        h: img.naturalHeight,
        place,
        caption: '',
        date: x.created,
      });
    } catch {
      /* image illisible : ignorée */
    }
  }
  return out;
}

export function initPdf(): void {
  pdfFormat.addEventListener('change', fillScales);
  pdfLevels.addEventListener('change', fillScales);
  pdfDims.addEventListener('change', fillScales);
  pdfPhotos.addEventListener('change', fillScales);

  $('pdf').addEventListener('click', () => {
    if (!store.level.walls.length && !store.level.items.length) return toast('Le niveau courant est vide.', 'error');
    $('pdf-levels-row').hidden = store.doc.levels.length < 2;
    if (store.doc.levels.length < 2) pdfLevels.value = 'current';
    pdfError.hidden = true;
    const ad = store.doc.settings.autoDims;
    pdfDims.value = ad === 'none' ? 'walls' : ad;
    const hasPhotos = store.doc.levels.some((l) => l.photos.length);
    pdfPhotos.disabled = !hasPhotos;
    if (!hasPhotos) pdfPhotos.checked = false;
    pdfShots.disabled = !store.doc.shots.length;
    if (!store.doc.shots.length) pdfShots.checked = false;
    $<HTMLInputElement>('pdf-sections').disabled = !store.doc.levels.some((l) => l.walls.length);
    fillScales();
    pdfDlg.showModal();
  });

  $('pdf-go').addEventListener('click', async (e) => {
    e.preventDefault();
    const go = $<HTMLButtonElement>('pdf-go');
    const pages = pdfPages();
    const multi = store.doc.levels.length > 1;
    const title = $<HTMLInputElement>('pdf-title').value.trim() || 'Projet';
    const views: ViewGroup[] = [];
    if ($<HTMLInputElement>('pdf-elev').checked) {
      // une série par niveau : chaque série a son échelle
      for (const { level, rooms } of pages) {
        const drawings: ElevDrawing[] = [];
        rooms.forEach((r, ri) =>
          furnishedSides(level, r).forEach((si) => {
            const d = wallElevation(store.doc, level, rooms, ri, si);
            if (d) drawings.push(d);
          }),
        );
        views.push({ title: `${title} — élévations des pièces${multi ? ` (${level.name})` : ''}`, drawings });
      }
    }
    if ($<HTMLInputElement>('pdf-sections').checked) {
      const roomsOfL = (l: Level) => roomsFor(l, store.version);
      const drawings = store.doc.sections.map((s) => sectionDrawing(store.doc, s, roomsOfL));
      for (let i = 0; i < 4; i++) {
        const d = facadeDrawing(store.doc, i, store.level.id, roomsOfL);
        if (d) drawings.push(d);
      }
      views.push({ title: `${title} — coupes et façades`, drawings });
    }
    go.disabled = true;
    try {
      const photos = pdfPhotos.checked ? await reportPhotos(pages.map((p) => p.level)) : undefined;
      const shots = pdfShots.checked ? await reportShots() : undefined;
      const err = await exportPdf(pages, {
        title: $<HTMLInputElement>('pdf-title').value.trim(),
        scale: parseInt(pdfScale.value, 10),
        format: pdfFormat.value as 'a4' | 'a3',
        dims: pdfDims.value as PdfDims,
        north: store.doc.settings.north,
        levelNames: multi,
        photoNumbers: photos?.length ? photoNumbers(store.doc) : undefined,
        sections: store.doc.sections,
        shots,
        views,
        photos,
      });
      if (err) {
        pdfError.textContent = err;
        pdfError.hidden = false;
      } else {
        pdfDlg.close();
      }
    } finally {
      go.disabled = false;
    }
  });
}
