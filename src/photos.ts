// Photos de l'existant : lecture (redimensionnée, date EXIF) et stockage des images dans IndexedDB
// (le localStorage est trop petit pour des photos).

export interface PhotoFile {
  dataUrl: string;
  /** date de prise de vue 'AAAA-MM-JJ' (EXIF, sinon date du fichier) */
  date?: string;
  w: number;
  h: number;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image illisible'));
    img.src = src;
  });
}

/** Lit une photo : JPEG de 1600 px au plus (orientation EXIF appliquée par le navigateur). */
export async function readPhoto(file: File, maxSide = 1600): Promise<PhotoFile> {
  let date: string | undefined;
  try {
    date = exifDate(await file.slice(0, 256 * 1024).arrayBuffer());
  } catch {
    /* EXIF absent ou illisible */
  }
  if (!date && file.lastModified) date = iso(new Date(file.lastModified));
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: c.toDataURL('image/jpeg', 0.85), date, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Date de prise de vue (DateTimeOriginal) d'un JPEG, au format 'AAAA-MM-JJ'. */
export function exifDate(buf: ArrayBuffer): string | undefined {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return undefined;
  let off = 2;
  while (off + 10 <= v.byteLength) {
    const marker = v.getUint16(off);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return undefined;
    const size = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return tiffDate(v, off + 10);
    off += 2 + size;
  }
  return undefined;
}

function tiffDate(v: DataView, start: number): string | undefined {
  const little = v.getUint16(start) === 0x4949;
  const u16 = (o: number) => v.getUint16(start + o, little);
  const u32 = (o: number) => v.getUint32(start + o, little);
  if (u16(2) !== 42) return undefined;
  const entries = (ifd: number): Map<number, number> => {
    const out = new Map<number, number>();
    const n = u16(ifd);
    for (let i = 0; i < n; i++) out.set(u16(ifd + 2 + i * 12), ifd + 2 + i * 12);
    return out;
  };
  const ascii = (e: number): string => {
    const count = u32(e + 4);
    const at = count > 4 ? u32(e + 8) : e + 8;
    let s = '';
    for (let i = 0; i < Math.min(count, 32) - 1; i++) s += String.fromCharCode(v.getUint8(start + at + i));
    return s;
  };
  const ifd0 = entries(u32(4));
  let raw: string | undefined;
  const exif = ifd0.get(0x8769);
  if (exif !== undefined) {
    const sub = entries(u32(exif + 8));
    const e = sub.get(0x9003) ?? sub.get(0x9004);
    if (e !== undefined) raw = ascii(e);
  }
  if (!raw && ifd0.has(0x0132)) raw = ascii(ifd0.get(0x0132)!);
  const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2})/);
  return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

// ---------- IndexedDB ----------

const DB = 'ywc-architect';
const STORE = 'images';
let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('base bloquée'));
  });
  return db;
}

function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function putImages(images: Record<string, string>): Promise<void> {
  const t = (await open()).transaction(STORE, 'readwrite');
  const s = t.objectStore(STORE);
  for (const [k, v] of Object.entries(images)) s.put(v, k);
  await done(t);
}

export async function loadImages(): Promise<Record<string, string>> {
  const t = (await open()).transaction(STORE, 'readonly');
  const out: Record<string, string> = {};
  const req = t.objectStore(STORE).openCursor();
  req.onsuccess = () => {
    const c = req.result;
    if (!c) return;
    out[String(c.key)] = c.value;
    c.continue();
  };
  await done(t);
  return out;
}

/** Supprime les images qui ne servent plus (à faire au démarrage : l'historique d'annulation est vide). */
export async function pruneImages(keep: Set<string>): Promise<void> {
  const t = (await open()).transaction(STORE, 'readwrite');
  const s = t.objectStore(STORE);
  const req = s.openKeyCursor();
  req.onsuccess = () => {
    const c = req.result;
    if (!c) return;
    if (!keep.has(String(c.key))) s.delete(c.key);
    c.continue();
  };
  await done(t);
}
