/**
 * A JPEG as a phone library hands it over, for the #6470 tests that every
 * photo claim strips its location: SOI, an EXIF block naming the device and
 * pointing at a GPS block (latitude 40°26'N), a quantization table, one scan,
 * the end marker. `CLEAN_PHOTO` is the same file with the EXIF gone, which is
 * exactly what `stripImageMetadata` stores back.
 *
 * `storageHoldingGeotaggedPhoto` answers `downloadFile` with it for a path
 * ending in a photo extension, so a service spec can hand any claimed path a
 * geotagged object and assert on `uploadFile`.
 */

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

const TIFF = [
  ...ascii('MM'),
  0x00,
  0x2a,
  0x00,
  0x00,
  0x00,
  0x08,
  // Two entries: Make (ASCII, 8 bytes at 0x26) and the GPSInfo pointer.
  0x00,
  0x02,
  0x01,
  0x0f,
  0x00,
  0x02,
  0x00,
  0x00,
  0x00,
  0x08,
  0x00,
  0x00,
  0x00,
  0x26,
  0x88,
  0x25,
  0x00,
  0x04,
  0x00,
  0x00,
  0x00,
  0x01,
  0x00,
  0x00,
  0x00,
  0x2e,
  0x00,
  0x00,
  0x00,
  0x00,
  ...ascii('PHONECO\0'),
  // GPS IFD: GPSLatitudeRef 'N'.
  0x00,
  0x01,
  0x00,
  0x01,
  0x00,
  0x02,
  0x00,
  0x00,
  0x00,
  0x02,
  ...ascii('N\0\0\0'),
  0x00,
  0x00,
  0x00,
  0x00,
];
const EXIF = [...ascii('Exif\0\0'), ...TIFF];
const APP1 = [0xff, 0xe1, 0x00, EXIF.length + 2, ...EXIF];
const IMAGE = [
  0xff, 0xdb, 0x00, 0x04, 0x00, 0x01, 0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0x12,
  0x34, 0xff, 0xd9,
];

export const GEOTAGGED_PHOTO = Uint8Array.from([0xff, 0xd8, ...APP1, ...IMAGE]);
export const CLEAN_PHOTO = Uint8Array.from([0xff, 0xd8, ...IMAGE]);

const PHOTO_PATH = /\.(jpe?g|png|webp)$/i;

/** A `downloadFile` that hands every photo path the geotagged JPEG. */
export function downloadsGeotaggedPhoto(): jest.Mock {
  return jest.fn(async (_bucket: string, path: string) =>
    PHOTO_PATH.test(path) ? GEOTAGGED_PHOTO : null,
  );
}
