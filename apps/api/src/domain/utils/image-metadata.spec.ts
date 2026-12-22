import { stripImageMetadata, withoutPhotoMetadata } from './image-metadata';
import { exifPayload, jpegExif } from '@repo/validation';

/**
 * Fixtures are built byte by byte, so each test states exactly which blocks a
 * file carries. The GPS block is a real EXIF GPS IFD (latitude 40°26'N), and
 * every assertion that "the location is gone" searches the output for its
 * bytes and for the ASCII a phone writes beside it.
 */

const bytes = (...parts: (number[] | Uint8Array | string)[]): Uint8Array => {
  const out: number[] = [];
  for (const part of parts) {
    if (typeof part === 'string') {
      for (const c of part) out.push(c.charCodeAt(0));
    } else {
      out.push(...part);
    }
  }
  return Uint8Array.from(out);
};

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u32 = (n: number) => [
  (n >>> 24) & 0xff,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];
const u32le = (n: number) => [...u32(n)].reverse();

const contains = (haystack: Uint8Array, needle: Uint8Array | string) => {
  const n = typeof needle === 'string' ? bytes(needle) : needle;
  outer: for (let i = 0; i + n.length <= haystack.length; i++) {
    for (let j = 0; j < n.length; j++) {
      if (haystack[i + j] !== n[j]) continue outer;
    }
    return true;
  }
  return false;
};

/**
 * A big-endian TIFF block: IFD0 with Make, Orientation (when given) and a GPS
 * IFD pointer, then the GPS IFD with a latitude.
 */
function phoneTiff(orientation?: number): Uint8Array {
  const entries: number[][] = [];
  // Make: ASCII, 8 bytes, stored at offset 0x60.
  entries.push([...u16(0x010f), ...u16(2), ...u32(8), ...u32(0x60)]);
  if (orientation !== undefined) {
    entries.push([
      ...u16(0x0112),
      ...u16(3),
      ...u32(1),
      ...u16(orientation),
      0,
      0,
    ]);
  }
  // GPSInfo pointer: LONG, to the GPS IFD at 0x70.
  entries.push([...u16(0x8825), ...u16(4), ...u32(1), ...u32(0x70)]);
  const ifd0 = [...u16(entries.length), ...entries.flat(), ...u32(0)];
  const tiff = new Uint8Array(0xa0);
  tiff.set(bytes('MM', [0, 0x2a], u32(8)), 0);
  tiff.set(ifd0, 8);
  tiff.set(bytes('PHONECO\0'), 0x60);
  // GPS IFD: GPSLatitudeRef 'N', GPSLatitude 40/1 26/1 0/1 (RATIONAL at 0x88).
  tiff.set(
    [
      ...u16(2),
      ...u16(1),
      ...u16(2),
      ...u32(2),
      ...bytes('N\0\0\0'),
      ...u16(2),
      ...u16(5),
      ...u32(3),
      ...u32(0x88),
      ...u32(0),
    ],
    0x70,
  );
  tiff.set([...u32(40), ...u32(1), ...u32(26), ...u32(1)], 0x88);
  return tiff;
}

const GPS_LATITUDE = bytes(u32(40), u32(1), u32(26), u32(1));

function segment(marker: number, payload: Uint8Array): Uint8Array {
  return bytes([0xff, marker], u16(payload.length + 2), payload);
}

const JFIF = segment(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]));
const ICC = segment(0xe2, bytes('ICC_PROFILE\0', [1, 1], 'profile'));
const DQT = segment(0xdb, bytes([0], new Array(64).fill(1)));
const SOF = segment(0xc0, bytes([8], u16(2), u16(2), [1, 1, 0x11, 0]));
const SOS = segment(0xda, bytes([1, 1, 0, 0, 0x3f, 0]));
// Entropy-coded data with a stuffed 0xFF00 and a restart marker in it.
const SCAN = bytes([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]);
const EOI = bytes([0xff, 0xd9]);

function phoneJpeg(orientation?: number): Uint8Array {
  return bytes(
    [0xff, 0xd8],
    segment(0xe1, bytes('Exif\0\0', phoneTiff(orientation))),
    JFIF,
    segment(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')),
    ICC,
    segment(0xe2, bytes('MPF\0', [0, 0, 0, 0])),
    segment(0xed, bytes('Photoshop 3.0\0', '8BIM IPTC location')),
    segment(0xfe, bytes('a comment')),
    DQT,
    SOF,
    SOS,
    SCAN,
    EOI,
    // A second picture appended by the phone, with EXIF of its own.
    bytes([0xff, 0xd8]),
    segment(0xe1, bytes('Exif\0\0', phoneTiff(6))),
    EOI,
  );
}

const cleanJpeg = (...extra: Uint8Array[]) =>
  bytes([0xff, 0xd8], JFIF, ...extra, ICC, DQT, SOF, SOS, SCAN, EOI);

describe('stripImageMetadata — JPEG', () => {
  it('removes EXIF, GPS, XMP, IPTC, comments and appended pictures', () => {
    const result = stripImageMetadata(phoneJpeg())!;

    expect(result.format).toBe('jpeg');
    expect(result.changed).toBe(true);
    expect(contains(result.bytes, GPS_LATITUDE)).toBe(false);
    expect(contains(result.bytes, 'PHONECO')).toBe(false);
    expect(contains(result.bytes, 'Exif')).toBe(false);
    expect(contains(result.bytes, 'xmpmeta')).toBe(false);
    expect(contains(result.bytes, 'IPTC')).toBe(false);
    expect(contains(result.bytes, 'MPF')).toBe(false);
    expect(contains(result.bytes, 'a comment')).toBe(false);
    // Everything the image needs survives byte for byte, in order.
    expect(result.bytes).toEqual(cleanJpeg());
  });

  it('keeps a rotated photo rotated with an orientation-only EXIF block', () => {
    const result = stripImageMetadata(phoneJpeg(6))!;

    expect(contains(result.bytes, GPS_LATITUDE)).toBe(false);
    expect(contains(result.bytes, 'PHONECO')).toBe(false);
    const exif = segment(
      0xe1,
      bytes(
        'Exif\0\0',
        'MM',
        [0, 0x2a],
        u32(8),
        u16(1),
        u16(0x0112),
        u16(3),
        u32(1),
        u16(6),
        [0, 0],
        u32(0),
      ),
    );
    expect(result.bytes).toEqual(
      bytes([0xff, 0xd8], JFIF, exif, ICC, DQT, SOF, SOS, SCAN, EOI),
    );
    // It sits after JFIF, which stays first.
    expect(result.bytes.subarray(2, 2 + JFIF.length)).toEqual(JFIF);
  });

  it('reads a little-endian EXIF orientation too', () => {
    // Orientation 8, then a GPSInfo pointer, which is what makes it worth
    // rewriting.
    const tiff = bytes(
      'II',
      [0x2a, 0],
      u32le(8),
      [2, 0],
      [0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0],
      [0x25, 0x88, 4, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      u32le(0),
    );
    const input = bytes(
      [0xff, 0xd8],
      segment(0xe1, bytes('Exif\0\0', tiff)),
      DQT,
      SOF,
      SOS,
      SCAN,
      EOI,
    );

    const result = stripImageMetadata(input)!;

    expect(
      contains(result.bytes, bytes(u16(0x0112), u16(3), u32(1), u16(8))),
    ).toBe(true);
  });

  it('drops an upright photo’s orientation tag rather than writing one', () => {
    const result = stripImageMetadata(phoneJpeg(1))!;
    expect(result.bytes).toEqual(cleanJpeg());
  });

  it('leaves a re-encoded photo whose EXIF identifies nothing as stored', () => {
    // What a phone's own JPEG encoder writes: orientation, colour space and
    // pixel size (ColorSpace 0xA001 in the EXIF sub-IFD), no device, no GPS.
    const tiff = bytes(
      'MM',
      [0, 0x2a],
      u32(8),
      u16(2),
      u16(0x0112),
      u16(3),
      u32(1),
      u16(6),
      [0, 0],
      u16(0x8769),
      u16(4),
      u32(1),
      u32(0x26),
      u32(0),
      u16(1),
      u16(0xa001),
      u16(3),
      u32(1),
      u16(1),
      [0, 0],
      u32(0),
    );
    const input = bytes(
      [0xff, 0xd8],
      JFIF,
      segment(0xe1, bytes('Exif\0\0', tiff)),
      DQT,
      SOF,
      SOS,
      SCAN,
      EOI,
    );

    const result = stripImageMetadata(input)!;

    expect(result.changed).toBe(false);
    expect(result.bytes).toBe(input);
  });

  it('rewrites when the device sits in the EXIF sub-IFD only', () => {
    const tiff = bytes(
      'MM',
      [0, 0x2a],
      u32(8),
      u16(1),
      u16(0x8769),
      u16(4),
      u32(1),
      u32(0x1a),
      u32(0),
      u16(1),
      u16(0xa431),
      u16(2),
      u32(4),
      bytes('SN1\0'),
      u32(0),
    );
    const input = bytes(
      [0xff, 0xd8],
      segment(0xe1, bytes('Exif\0\0', tiff)),
      DQT,
      SOF,
      SOS,
      SCAN,
      EOI,
    );

    expect(stripImageMetadata(input)!.bytes).toEqual(
      bytes([0xff, 0xd8], DQT, SOF, SOS, SCAN, EOI),
    );
  });

  it('changes nothing on its own output', () => {
    for (const orientation of [undefined, 3, 6]) {
      const once = stripImageMetadata(phoneJpeg(orientation))!.bytes;
      const twice = stripImageMetadata(once)!;
      expect(twice.changed).toBe(false);
      expect(twice.bytes).toBe(once);
    }
  });

  it('reports no change for a photo that never carried metadata', () => {
    const clean = cleanJpeg();
    const result = stripImageMetadata(clean)!;
    expect(result.changed).toBe(false);
    expect(result.bytes).toBe(clean);
  });

  it('removes an APP segment between the scans of a progressive JPEG', () => {
    const input = bytes(
      [0xff, 0xd8],
      DQT,
      SOF,
      SOS,
      SCAN,
      segment(0xe1, bytes('Exif\0\0', phoneTiff())),
      SOS,
      SCAN,
      EOI,
    );
    const result = stripImageMetadata(input)!;
    expect(result.bytes).toEqual(
      bytes([0xff, 0xd8], DQT, SOF, SOS, SCAN, SOS, SCAN, EOI),
    );
  });

  it('leaves a truncated or malformed JPEG alone', () => {
    const full = phoneJpeg();
    expect(stripImageMetadata(full.subarray(0, 60))).toBeNull();
    const noEnd = bytes([0xff, 0xd8], DQT, SOF, SOS, SCAN);
    expect(stripImageMetadata(noEnd)).toBeNull();
    // A segment length that runs past the end of the file.
    expect(
      stripImageMetadata(bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0])),
    ).toBeNull();
  });
});

// ── PNG ───────────────────────────────────────────────────────────────────

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = bytes(type, data);
  return bytes(u32(data.length), body, u32(crc32(body)));
}

const PNG_SIGNATURE = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IHDR = chunk('IHDR', bytes(u32(1), u32(1), [8, 6, 0, 0, 0]));
const IDAT = chunk('IDAT', bytes([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1]));
const IEND = chunk('IEND', bytes());

describe('stripImageMetadata — PNG', () => {
  it('removes eXIf, text chunks and tIME, keeping the image chunks', () => {
    const input = bytes(
      PNG_SIGNATURE,
      IHDR,
      chunk('eXIf', phoneTiff()),
      chunk('iTXt', bytes('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>')),
      chunk('tEXt', bytes('Comment\0taken at home')),
      chunk('tIME', bytes([7, 0xea, 12, 1, 0, 0, 0])),
      IDAT,
      IEND,
      bytes('trailing'),
    );

    const result = stripImageMetadata(input)!;

    expect(result.format).toBe('png');
    expect(result.changed).toBe(true);
    expect(result.bytes).toEqual(bytes(PNG_SIGNATURE, IHDR, IDAT, IEND));
  });

  it('leaves a PNG whose only extra chunk is a timestamp as stored', () => {
    const input = bytes(
      PNG_SIGNATURE,
      IHDR,
      chunk('tIME', bytes([7, 0xea, 12, 1, 0, 0, 0])),
      IDAT,
      IEND,
    );
    expect(stripImageMetadata(input)!.changed).toBe(false);
  });

  it('keeps orientation as an orientation-only eXIf with a valid CRC', () => {
    const input = bytes(
      PNG_SIGNATURE,
      IHDR,
      chunk('eXIf', phoneTiff(6)),
      IDAT,
      IEND,
    );

    const result = stripImageMetadata(input)!;

    const tiff = bytes(
      'MM',
      [0, 0x2a],
      u32(8),
      u16(1),
      u16(0x0112),
      u16(3),
      u32(1),
      u16(6),
      [0, 0],
      u32(0),
    );
    expect(result.bytes).toEqual(
      bytes(PNG_SIGNATURE, IHDR, chunk('eXIf', tiff), IDAT, IEND),
    );
    expect(stripImageMetadata(result.bytes)!.changed).toBe(false);
  });
});

// ── WebP ──────────────────────────────────────────────────────────────────

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  return bytes(type, u32le(data.length), data, data.length % 2 ? [0] : []);
}

function webp(...chunks: Uint8Array[]): Uint8Array {
  const body = bytes('WEBP', ...chunks);
  return bytes('RIFF', u32le(body.length), body);
}

const VP8X = (flags: number) =>
  riffChunk('VP8X', bytes([flags, 0, 0, 0], [0, 0, 0], [0, 0, 0]));
const VP8 = riffChunk('VP8 ', bytes([1, 2, 3, 4, 5]));

describe('stripImageMetadata — WebP', () => {
  it('removes EXIF and XMP and clears their header flags', () => {
    const input = webp(
      VP8X(0x0c),
      VP8,
      riffChunk('EXIF', phoneTiff()),
      riffChunk('XMP ', bytes('<x:xmpmeta/>')),
    );

    const result = stripImageMetadata(input)!;

    expect(result.format).toBe('webp');
    expect(result.bytes).toEqual(webp(VP8X(0), VP8));
  });

  it('keeps orientation in an orientation-only EXIF chunk', () => {
    const input = webp(
      VP8X(0x08),
      VP8,
      riffChunk('EXIF', bytes('Exif\0\0', phoneTiff(3))),
    );

    const result = stripImageMetadata(input)!;

    expect(contains(result.bytes, GPS_LATITUDE)).toBe(false);
    expect(contains(result.bytes, 'PHONECO')).toBe(false);
    expect(result.bytes[20]).toBe(0x08);
    expect(
      contains(result.bytes, bytes(u16(0x0112), u16(3), u32(1), u16(3))),
    ).toBe(true);
    expect(stripImageMetadata(result.bytes)!.changed).toBe(false);
  });

  it('removes metadata from a simple WebP, which should not hold any (#8652)', () => {
    const input = webp(
      VP8,
      riffChunk('EXIF', phoneTiff(3)),
      riffChunk('XMP ', bytes('<x:xmpmeta/>')),
    );
    expect(stripImageMetadata(input)!.bytes).toEqual(webp(VP8));
  });

  it('leaves a simple WebP, which cannot hold metadata, as it is', () => {
    const input = webp(VP8);
    expect(stripImageMetadata(input)!.changed).toBe(false);
  });
});

describe('stripImageMetadata — other files', () => {
  it('returns null for GIF, PDF and empty input', () => {
    expect(stripImageMetadata(bytes('GIF89a', [1, 0, 1, 0]))).toBeNull();
    expect(stripImageMetadata(bytes('%PDF-1.7'))).toBeNull();
    expect(stripImageMetadata(new Uint8Array(0))).toBeNull();
  });
});

describe('withoutPhotoMetadata', () => {
  it('strips a photo and passes anything else through', () => {
    expect(withoutPhotoMetadata(phoneJpeg())).toEqual(cleanJpeg());
    const pdf = bytes('%PDF-1.7');
    expect(withoutPhotoMetadata(pdf)).toBe(pdf);
  });
});

/**
 * A big-endian TIFF block a camera writes: IFD0 with Make, an EXIF sub-IFD
 * pointer and a GPS pointer; the EXIF sub-IFD with the capture time, its
 * offset and fraction of a second (#7567).
 */
function datedPhoneTiff(): Uint8Array {
  const tiff = new Uint8Array(0x100);
  tiff.set(bytes('MM', [0, 0x2a], u32(8)), 0);
  tiff.set(
    [
      ...u16(3),
      ...u16(0x010f),
      ...u16(2),
      ...u32(8),
      ...u32(0x60),
      ...u16(0x8769),
      ...u16(4),
      ...u32(1),
      ...u32(0xa0),
      ...u16(0x8825),
      ...u16(4),
      ...u32(1),
      ...u32(0x70),
      ...u32(0),
    ],
    8,
  );
  tiff.set(bytes('PHONECO\0'), 0x60);
  tiff.set(
    [...u16(1), ...u16(2), ...u16(5), ...u32(3), ...u32(0xf0), ...u32(0)],
    0x70,
  );
  tiff.set([...u32(40), ...u32(1)], 0xf0);
  tiff.set(
    [
      ...u16(3),
      ...u16(0x9003),
      ...u16(2),
      ...u32(20),
      ...u32(0xd0),
      ...u16(0x9011),
      ...u16(2),
      ...u32(7),
      ...u32(0xe8),
      ...u16(0x9291),
      ...u16(2),
      ...u32(3),
      ...bytes('42\0\0'),
      ...u32(0),
    ],
    0xa0,
  );
  tiff.set(bytes('2025:06:01 14:30:05\0'), 0xd0);
  tiff.set(bytes('+02:00\0'), 0xe8);
  return tiff;
}

describe('stripImageMetadata — the capture time (#7567)', () => {
  const dated = () =>
    bytes(
      [0xff, 0xd8],
      JFIF,
      segment(0xe1, bytes('Exif\0\0', datedPhoneTiff())),
      ICC,
      DQT,
      SOF,
      SOS,
      SCAN,
      EOI,
    );

  it('keeps the capture time while the location and device go', () => {
    const result = stripImageMetadata(dated())!;

    expect(result.changed).toBe(true);
    expect(contains(result.bytes, bytes(u32(40), u32(1)))).toBe(false);
    expect(contains(result.bytes, 'PHONECO')).toBe(false);
    expect(jpegExif(result.bytes)).toEqual({
      orientation: 1,
      taken: {
        dateTime: '2025:06:01 14:30:05',
        offset: '+02:00',
        subSec: '42',
      },
      identifies: false,
    });
  });

  it('changes nothing on its own output', () => {
    const once = stripImageMetadata(dated())!.bytes;
    const twice = stripImageMetadata(once)!;
    expect(twice.changed).toBe(false);
    expect(twice.bytes).toBe(once);
  });

  it('leaves a photo whose EXIF holds only orientation and date as stored', () => {
    const input = cleanJpeg(
      segment(
        0xe1,
        exifPayload(6, { dateTime: '2024:12:31 23:59:59', offset: '-05:00' }),
      ),
    );
    const result = stripImageMetadata(input)!;
    expect(result.changed).toBe(false);
    expect(result.bytes).toBe(input);
  });

  it('keeps orientation and date together in a PNG', () => {
    const png = bytes(
      PNG_SIGNATURE,
      chunk('IHDR', new Uint8Array(13)),
      chunk('eXIf', datedPhoneTiff()),
      chunk('IDAT', bytes([1, 2, 3])),
      chunk('IEND', new Uint8Array(0)),
    );
    const result = stripImageMetadata(png)!;
    expect(result.changed).toBe(true);
    expect(contains(result.bytes, 'PHONECO')).toBe(false);
    expect(contains(result.bytes, '2025:06:01 14:30:05')).toBe(true);
  });
});
