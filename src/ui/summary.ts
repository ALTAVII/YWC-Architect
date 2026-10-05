import { catalogEntry } from '../catalog';
import { STATUS_LABELS, Status, summary } from '../model';
import { roomsFor, roomsOf } from '../rooms';
import { $, esc, fmt, store } from './ctx';

// Métré : surfaces, longueurs, comptages par phase et par type.
export function renderSummary(): void {
  const level = store.level;
  const s = summary(level);
  const rooms = roomsOf(store);
  const row = (k: string, v: string) => `<div class="stat"><span>${k}</span><span>${v}</span></div>`;
  const total = rooms.reduce((a, r) => a + r.area, 0);

  let html = '';
  if (rooms.length) {
    html += rooms.map((r, i) => row(esc(r.name || `Pièce ${i + 1}`), `${fmt(r.area)} m²`)).join('');
    html += row('<strong>Surface du niveau</strong>', `<strong>${fmt(total)} m²</strong>`);
  }
  if (store.doc.levels.length > 1) {
    const all = store.doc.levels.reduce((a, l) => a + roomsFor(l, store.version).reduce((b, r) => b + r.area, 0), 0);
    html += row('<strong>Surface totale (tous niveaux)</strong>', `<strong>${fmt(all)} m²</strong>`);
  }
  if (html) html += '<div style="height:10px"></div>';
  html +=
    row('Murs', String(s.walls)) +
    row('Portes', String(s.doors)) +
    row('Fenêtres', String(s.windows)) +
    row('Meubles et équipements', String(s.items)) +
    row('Longueur de murs', `${fmt(s.length)} m`) +
    row('Surface à peindre (2 faces)', `${fmt(s.netFace * 2)} m²`);

  if (s.phase.demolish.length || s.phase.new.length) {
    html += '<h4>Phases</h4>';
    for (const st of ['demolish', 'new'] as Status[]) {
      const p = s.phase[st];
      if (p.length) html += row(STATUS_LABELS[st], `${fmt(p.length)} m · ${fmt(p.face)} m²`);
    }
  }
  // équipements par type (utile pour le chiffrage : prises, radiateurs…)
  const counts = new Map<string, number>();
  for (const it of level.items) counts.set(it.type, (counts.get(it.type) ?? 0) + 1);
  if (counts.size) {
    html += '<h4>Équipements</h4>';
    html += [...counts.entries()]
      .sort((a, b) => catalogEntry(a[0]).cat.localeCompare(catalogEntry(b[0]).cat))
      .map(([t, n]) => row(esc(catalogEntry(t).label), String(n)))
      .join('');
  }
  $('summary').innerHTML = html;
}
