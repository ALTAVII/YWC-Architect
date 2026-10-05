import { Settings } from './model';

/**
 * Direction du soleil dans le repère du plan.
 * Retourne { x, y, up } (vecteur unitaire vers le soleil : x/y du plan, up = vertical)
 * et la hauteur du soleil en degrés (négative la nuit).
 */
export function sunDirection(s: Settings): { x: number; y: number; up: number; elevation: number; azimuth: number } {
  const [mm, dd] = s.date.split('-').map((v) => parseInt(v, 10));
  const day = dayOfYear(mm || 6, dd || 21);
  const rad = Math.PI / 180;
  const decl = 23.44 * rad * Math.sin(((2 * Math.PI) / 365) * (284 + day));
  const lat = s.latitude * rad;
  const H = (s.hour - 12) * 15 * rad; // angle horaire (heure solaire)

  const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  // azimut compté depuis le nord, sens horaire (est = 90°)
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) + Math.PI;

  const east = Math.sin(az) * Math.cos(alt);
  const north = Math.cos(az) * Math.cos(alt);
  // nord et est exprimés dans le plan (y vers le bas)
  const n = s.north * rad;
  const N = { x: Math.sin(n), y: -Math.cos(n) };
  const Ea = { x: Math.cos(n), y: Math.sin(n) };
  return {
    x: N.x * north + Ea.x * east,
    y: N.y * north + Ea.y * east,
    up: Math.sin(alt),
    elevation: alt / rad,
    azimuth: az / rad,
  };
}

function dayOfYear(month: number, day: number): number {
  const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let n = day;
  for (let i = 0; i < month - 1; i++) n += days[i];
  return n;
}
