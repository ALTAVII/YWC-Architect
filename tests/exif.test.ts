import { describe, expect, it } from 'vitest';
import { exifDate } from '../src/photos';

/** JPEG minimal : SOI + APP1 Exif avec DateTimeOriginal dans le sous-IFD. */
function jpegWithExif(date: string, little = true): ArrayBuffer {
  const ascii = new TextEncoder().encode(date + '\0'); // 20 octets
  const tiff: number[] = [];
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) =>
    little
      ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]
      : [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  // IFD0 @8 : 1 entrée (ExifIFD 0x8769 -> 26)
  tiff.push(...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0));
  // sous-IFD @26 : 1 entrée (0x9003, ASCII, 20 octets @44)
  tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(20), ...u32(44), ...u32(0));
  tiff.push(...ascii);
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = exif.length + 2;
  const bytes = [0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...exif, 0xff, 0xda];
  return new Uint8Array(bytes).buffer;
}

describe('exifDate', () => {
  it.each([true, false])('lit DateTimeOriginal (little endian : %s)', (little) => {
    expect(exifDate(jpegWithExif('2023:07:14 10:20:30', little))).toBe('2023-07-14');
  });

  it('ignore une date nulle', () => {
    expect(exifDate(jpegWithExif('0000:00:00 00:00:00'))).toBeUndefined();
  });

  it("retourne undefined pour autre chose qu'un JPEG", () => {
    expect(exifDate(new Uint8Array([1, 2, 3, 4, 5]).buffer)).toBeUndefined();
    expect(exifDate(new ArrayBuffer(0))).toBeUndefined();
  });
});
