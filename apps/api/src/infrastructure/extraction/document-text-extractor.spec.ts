import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  DocumentTextExtractor,
  EXTRACT_MAX_BYTES,
  EXTRACT_MAX_PAGES,
} from './document-text-extractor';
import {
  columnOf,
  serialDateText,
  sheetText,
  type SheetRow,
} from './office-xml-text';

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DRAW = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PRES = 'http://schemas.openxmlformats.org/presentationml/2006/main';

async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const archive = new JSZip();
  for (const [path, text] of Object.entries(files)) archive.file(path, text);
  return archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * A two-sheet workbook the way Excel and Google Sheets write one: shared
 * strings (one with a rich run and a blank line inside the cell), an inline
 * string, a date style and a date-time, and a header row.
 */
function workbook(): Promise<Uint8Array> {
  const shared = [
    'Task',
    'Steps',
    'Assignee',
    'Day',
    'Start',
    'Clean laundry room',
    null,
    'Alex Kim',
    'Wednesday',
    'Kitchen',
    'Sam Lee',
    'Rows without a header',
  ];
  const si = shared
    .map((text) =>
      text === null
        ? '<si><r><t xml:space="preserve">Take out trash.\n\n</t></r><r><t>Sweep.</t></r><rPh><t>x</t></rPh></si>'
        : `<si><t>${text}</t></si>`,
    )
    .join('');
  const s = (ref: string, index: number) =>
    `<c r="${ref}" t="s"><v>${index}</v></c>`;
  return zip({
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="Fall" sheetId="1" r:id="rId1"/><sheet name="Spring" sheetId="2" r:id="rId2"/><sheet name="Calc" sheetId="3" state="veryHidden" r:id="rId3"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Target="sharedStrings.xml"/><Relationship Id="rId5" Target="styles.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst xmlns="${MAIN}">${si}</sst>`,
    'xl/styles.xml': `<styleSheet xmlns="${MAIN}"><numFmts><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd h:mm"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}"><sheetData><row r="1">${s('A1', 0)}${s('B1', 1)}${s('C1', 2)}${s('D1', 3)}${s('E1', 4)}</row><row r="2">${s('A2', 5)}${s('B2', 6)}${s('C2', 7)}${s('D2', 8)}<c r="E2" s="1"><v>46267</v></c></row><row r="4">${s('A4', 9)}<c r="C4" t="inlineStr"><is><t>Sam Lee</t></is></c><c r="E4" s="2"><v>46268.8125</v></c></row><row r="5"><c r="A5"/></row></sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet xmlns="${MAIN}"><sheetData><row>${s('A1', 11)}</row><row><c><v>42</v></c><c><v>7</v></c></row></sheetData></worksheet>`,
    'xl/worksheets/sheet3.xml': `<worksheet xmlns="${MAIN}"><sheetData><row><c t="inlineStr"><is><t>secret workings</t></is></c></row></sheetData></worksheet>`,
  });
}

/** A two-slide deck, the first with speaker notes. */
function deck(): Promise<Uint8Array> {
  const slide = (...lines: string[]) =>
    `<p:sld xmlns:p="${PRES}" xmlns:a="${DRAW}"><p:cSld><p:spTree>${lines
      .map(
        (line) =>
          `<p:sp><p:txBody><a:p><a:r><a:t>${line}</a:t></a:r></a:p></p:txBody></p:sp>`,
      )
      .join('')}</p:spTree></p:cSld></p:sld>`;
  return zip({
    'ppt/presentation.xml': `<p:presentation xmlns:p="${PRES}" xmlns:r="${REL}"><p:sldIdLst><p:sldId id="256" r:id="rId7"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId2" Target="slides/slide2.xml"/><Relationship Id="rId7" Target="slides/slide1.xml"/></Relationships>`,
    'ppt/slides/slide1.xml': slide('Rush plan', 'Week one: open house'),
    'ppt/slides/_rels/slide1.xml.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Target="../notesSlides/notesSlide1.xml"/></Relationships>`,
    'ppt/notesSlides/notesSlide1.xml': slide('Book the lawn by Friday.', '1'),
    'ppt/slides/slide2.xml': slide('Budget'),
  });
}

/**
 * A two-paragraph Word document ("Risk policy" / "Every event needs a sober
 * monitor."), zipped once and kept here so the spec reads a real .docx
 * without a fixture file.
 */
const DOCX = Buffer.from(
  [
    'UEsDBAoAAAAIALsRbF3MVIwQ4AAAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbH2Qy07DMBBF',
    'f8XyFsUTukAIJekCyhJYlA+w7Eli4Zc8bil/z6QtXaDC0r6PM7rd+hC82GMhl2Ivb1UrBUaTrItT',
    'L9+3z829XA/d9isjCbZG6uVca34AIDNj0KRSxsjKmErQlZ9lgqzNh54QVm17BybFirE2demQQ/eE',
    'o975KjYH/j5hC3qS4vFkXFi91Dl7Z3RlHfbR/qI0Z4Li5NFDs8t0wwYJVwmL8jfgnHvlHYqzKN50',
    'qS86sAs+U7Fgk9kFTqr/a67cmcbRGbzkl7ZckkEiHjh4dVGCdvHnfjjOPXwDUEsDBAoAAAAAALsR',
    'bF0AAAAAAAAAAAAAAAAGAAAAX3JlbHMvUEsDBAoAAAAIALsRbF02V97cogAAABgBAAALAAAAX3Jl',
    'bHMvLnJlbHONzzsOwjAMBuCrRN6pCwNCqGkXhNQVlQNEiZtGNA8l4XV7MjBQxMBo+/dnuekedmY3',
    'isl4x2Fd1cDISa+M0xzOw3G1g65tTjSLXBJpMiGxsuIShynnsEdMciIrUuUDuTIZfbQilzJqDEJe',
    'hCbc1PUW46cBS5P1ikPs1RrY8Az0j+3H0Ug6eHm15PKPE1+JIouoKXO4+6hQvdtVYQHbBhcvti9Q',
    'SwMECgAAAAAAuxFsXQAAAAAAAAAAAAAAAAUAAAB3b3JkL1BLAwQKAAAACAC7EWxdKDF0k7IAAAAG',
    'AQAAEQAAAHdvcmQvZG9jdW1lbnQueG1sbY9NagMxDIWvYrzveJpFKcP8rNoDhPQAjq1kTMaSkZxM',
    '5/axAyFQuvmEpMfTUz/9xkXdgCUQDvq9abUCdOQDngf9c/h++9TT2K+dJ3eNgFkVPUq3DnrOOXXG',
    'iJshWmkoAZbdiTjaXFo+m5XYJyYHIsUuLmbXth8m2oC6Wh7Jb7WmCq7I4z7IRSVagtt6UweV/GD6',
    'q/0qsTcFt5oKAbwoq4SOwCoShkzc/GNhnnfN66fxDlBLAQIUAAoAAAAIALsRbF3MVIwQ4AAAAJwB',
    'AAATAAAAAAAAAAAAAAAAAAAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQACgAAAAAAuxFsXQAA',
    'AAAAAAAAAAAAAAYAAAAAAAAAAAAQAAAAEQEAAF9yZWxzL1BLAQIUAAoAAAAIALsRbF02V97cogAA',
    'ABgBAAALAAAAAAAAAAAAAAAAADUBAABfcmVscy8ucmVsc1BLAQIUAAoAAAAAALsRbF0AAAAAAAAA',
    'AAAAAAAFAAAAAAAAAAAAEAAAAAACAAB3b3JkL1BLAQIUAAoAAAAIALsRbF0oMXSTsgAAAAYBAAAR',
    'AAAAAAAAAAAAAAAAACMCAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAABQAFACABAAAEAwAAAAA=',
  ].join(''),
  'base64',
);

async function pdf(pages: string[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const text of pages) {
    const page = document.addPage([612, 792]);
    if (text) page.drawText(text, { x: 72, y: 700, size: 12, font });
  }
  return document.save();
}

const text = (value: string) => new TextEncoder().encode(value);

describe('DocumentTextExtractor', () => {
  const extractor = new DocumentTextExtractor();

  it('reads a PDF one section per page, so a passage keeps its page', async () => {
    const result = await extractor.extract({
      bytes: await pdf(['Dues are 225 dollars.', 'Fines are 25 dollars.']),
      contentType: 'application/pdf',
      fileName: 'bylaws.pdf',
    });
    expect(result).toEqual({
      status: 'ok',
      sections: [
        { heading: null, page: 1, text: 'Dues are 225 dollars.' },
        { heading: null, page: 2, text: 'Fines are 25 dollars.' },
      ],
    });
  });

  it('goes by the bytes, not by what the upload claimed to be', async () => {
    const result = await extractor.extract({
      bytes: await pdf(['Dues are 225 dollars.']),
      contentType: 'image/png',
      fileName: 'photo.png',
    });
    expect(result.status).toBe('ok');
  });

  it('skips a PDF with no text layer as having no text', async () => {
    await expect(
      extractor.extract({
        bytes: await pdf(['', '']),
        contentType: 'application/pdf',
        fileName: 'scan.pdf',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'no_text' });
  });

  it('skips a PDF past the page limit without reading it', async () => {
    await expect(
      extractor.extract({
        bytes: await pdf(new Array<string>(EXTRACT_MAX_PAGES + 1).fill('')),
        contentType: 'application/pdf',
        fileName: 'archive.pdf',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
  });

  it('skips a damaged PDF as unreadable', async () => {
    await expect(
      extractor.extract({
        bytes: text('%PDF-1.7 this is not really a pdf'),
        contentType: 'application/pdf',
        fileName: 'broken.pdf',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'unreadable' });
  });

  it('reads a Word document', async () => {
    const result = await extractor.extract({
      bytes: DOCX,
      contentType: DOCX_TYPE,
      fileName: 'risk-policy.docx',
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].text).toContain('Risk policy');
    expect(result.sections[0].text).toContain(
      'Every event needs a sober monitor.',
    );
  });

  it('reads a spreadsheet row by row, each row under its column names', async () => {
    const result = await extractor.extract({
      bytes: await workbook(),
      contentType: XLSX_TYPE,
      fileName: 'chores.xlsx',
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.sections.map((s) => s.heading)).toEqual(['Fall', 'Spring']);
    const fall = result.sections[0].text;
    expect(fall).toContain('Columns: Task, Steps, Assignee, Day, Start');
    expect(fall).toContain(
      'Task: Clean laundry room · Steps: Take out trash.\nSweep. · Assignee: Alex Kim · Day: Wednesday · Start: 2026-09-02',
    );
    // A row is one paragraph: the blank line in its cell does not split it.
    expect(fall.split('\n\n')).toHaveLength(3);
    expect(fall).toContain(
      'Task: Kitchen · Assignee: Sam Lee · Start: 2026-09-03 19:30',
    );
    expect(result.sections[1].text).toBe('Rows without a header\n\n42 | 7');
  });

  it('finds a header under a title row, and says so for a sheet with none', () => {
    const row = (...cells: (string | null)[]): SheetRow =>
      cells.flatMap((value, col) =>
        value === null ? [] : [[col, value] as [number, string]],
      );
    expect(
      sheetText([
        row('Fall 2026 housing tasks'),
        row('Task', 'Day'),
        row('Sweep', 'Monday'),
        row(null, 'Friday'),
      ]),
    ).toBe(
      'Fall 2026 housing tasks\n\nColumns: Task, Day\n\nTask: Sweep · Day: Monday\n\nDay: Friday',
    );
    // A year names a column; other numbers are data.
    expect(
      sheetText([row('Item', '2025', '2026'), row('Formal', '1200', '1300')]),
    ).toBe(
      'Columns: Item, 2025, 2026\n\nItem: Formal · 2025: 1200 · 2026: 1300',
    );
    expect(sheetText([row('10', '12'), row('11', '13')])).toBe(
      '10 | 12\n\n11 | 13',
    );
  });

  it('reads Excel dates, 1904 dates and times of day, and keeps a number no date can be', () => {
    expect(serialDateText(46267, false)).toBe('2026-09-02');
    expect(serialDateText(46267.999999, false)).toBe('2026-09-03');
    expect(serialDateText(59, false)).toBe('1900-02-28');
    expect(serialDateText(0.3125, false)).toBe('07:30');
    expect(serialDateText(0.3125, true)).toBe('07:30');
    expect(serialDateText(44805, true)).toBe('2026-09-02');
    expect(serialDateText(5551234567, false)).toBeNull();
  });

  it('takes a column past XFD for no column at all', () => {
    expect(columnOf('A1')).toBe(0);
    expect(columnOf('XFD9')).toBe(16383);
    expect(columnOf('XFE9')).toBeNull();
    expect(columnOf('LZZZZZZ1')).toBeNull();
  });

  it('reads past a bad part, a huge column, a stray date and a missing styles part', async () => {
    const bytes = await zip({
      'xl/workbook.xml': `\uFEFF<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="A" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="styles.xml"/><Relationship Id="rId3" Target="sharedStrings.xml"/></Relationships>`,
      'xl/sharedStrings.xml': '',
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}"><sheetData><row><c r="A1" t="inlineStr"><is><t>Phone &amp; ID</t></is></c><c r="LZZZZZZ1" t="inlineStr"><is><t>nowhere</t></is></c><c r="B1" s="1"><v>5551234567</v></c></row></sheetData></worksheet>`,
    });
    await expect(
      extractor.extract({ bytes, contentType: XLSX_TYPE, fileName: 'a.xlsx' }),
    ).resolves.toEqual({
      status: 'ok',
      sections: [
        { heading: null, page: null, text: 'Phone & ID | 5551234567' },
      ],
    });
  });

  it('stops reading a zip that unpacks past the limit, counting every part', async () => {
    const big = (bytes: number) =>
      `<worksheet xmlns="${MAIN}"><sheetData>${' '.repeat(bytes)}</sheetData></worksheet>`;
    // Each sheet is under the limit alone; together they are over it.
    const sheets = Array.from({ length: 3 }, (_, i) => i + 1);
    const bomb = await zip({
      'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((i) => `<sheet name="S${i}" r:id="rId${i}"/>`).join('')}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG_REL}">${sheets.map((i) => `<Relationship Id="rId${i}" Target="worksheets/sheet${i}.xml"/>`).join('')}</Relationships>`,
      ...Object.fromEntries(
        sheets.map((i) => [
          `xl/worksheets/sheet${i}.xml`,
          big(12 * 1024 * 1024),
        ]),
      ),
    });
    expect(bomb.byteLength).toBeLessThan(1024 * 1024);
    await expect(
      extractor.extract({ bytes: bomb, contentType: null, fileName: 'x.xlsx' }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
  });

  it('skips a Word document whose ZIP unpacks past the limit', async () => {
    const padding = ' '.repeat(40 * 1024 * 1024);
    const archive = new JSZip();
    archive.file(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    archive.file(
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    archive.file(
      'word/document.xml',
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><!--${padding}--></w:body></w:document>`,
    );
    const oversized = await archive.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });
    expect(oversized.byteLength).toBeLessThan(1024 * 1024);
    await expect(
      extractor.extract({
        bytes: oversized,
        contentType: DOCX_TYPE,
        fileName: 'oversized.docx',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
  });

  it('skips a small Word archive whose XML holds too many tiny elements for the parser memory cap', async () => {
    const archive = new JSZip();
    archive.file(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    archive.file(
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    archive.file(
      'word/document.xml',
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${'<a/>'.repeat(262_144)}</w:body></w:document>`,
    );
    const dense = await archive.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });
    expect(dense.byteLength).toBeLessThan(10 * 1024);
    await expect(
      extractor.extract({
        bytes: dense,
        contentType: DOCX_TYPE,
        fileName: 'dense.docx',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
  });

  describe('ZIP limits', () => {
    // The extractor counts the bytes it actually inflates, not the sizes an
    // entry declares, so the size fixture has to really unpack past 32 MiB.
    // Compressing 36 MiB in pure JS is most of the cost (~0.6 s locally, many
    // times that on a loaded merge-queue runner, #7801), so both fixtures are
    // built once here, under their own timeout, and each test's 5 s budget
    // covers only the extractor.
    const FIXTURE_TIMEOUT_MS = 30_000;
    let multiPart: Uint8Array;
    let manyEntries: Uint8Array;

    beforeAll(async () => {
      multiPart = await zip({
        '[Content_Types].xml': '<Types/>',
        'word/document.xml':
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hi</w:t></w:r></w:p></w:body></w:document>',
        'word/media/part1.bin': ' '.repeat(12 * 1024 * 1024),
        'word/media/part2.bin': ' '.repeat(12 * 1024 * 1024),
        'word/media/part3.bin': ' '.repeat(12 * 1024 * 1024),
      });
      manyEntries = await zip(
        Object.fromEntries(
          Array.from({ length: 1_001 }, (_, i) => [`word/p${i}.xml`, 'x']),
        ),
      );
    }, FIXTURE_TIMEOUT_MS);

    it('skips a Word document whose entries unpack past the cumulative limit', async () => {
      expect(multiPart.byteLength).toBeLessThan(1024 * 1024);
      await expect(
        extractor.extract({
          bytes: multiPart,
          contentType: DOCX_TYPE,
          fileName: 'multi-part.docx',
        }),
      ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
    });

    it('skips a Word document with more entries than the ZIP limit', async () => {
      await expect(
        extractor.extract({
          bytes: manyEntries,
          contentType: DOCX_TYPE,
          fileName: 'many-entries.docx',
        }),
      ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
    });
  });

  it('skips a damaged Word document as unreadable', async () => {
    const corruptZip = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0xff, 0xff,
    ]);
    await expect(
      extractor.extract({
        bytes: corruptZip,
        contentType: DOCX_TYPE,
        fileName: 'broken.docx',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'unreadable' });
  });

  it('refuses a sheet whose words pass the limit, rather than reading part of it', async () => {
    const rows =
      '<row><c t="inlineStr"><is><t>Alex Kim, dues paid in full</t></is></c></row>'.repeat(
        60_000,
      );
    const bytes = await zip({
      'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="A" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}"><sheetData>${rows}</sheetData></worksheet>`,
    });
    const started = Date.now();
    await expect(
      extractor.extract({
        bytes,
        contentType: XLSX_TYPE,
        fileName: 'roster',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('knows a workbook or a deck by its declared type alone, or its name alone', async () => {
    const cases: Array<[string | null, string]> = [
      [XLSX_TYPE, 'upload'],
      [null, 'chores.xlsx'],
    ];
    for (const [contentType, fileName] of cases) {
      const read = await extractor.extract({
        bytes: await workbook(),
        contentType,
        fileName,
      });
      expect(read.status).toBe('ok');
    }
    const deckByType = await extractor.extract({
      bytes: await deck(),
      contentType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      fileName: 'upload',
    });
    expect(deckByType.status).toBe('ok');
  });

  it('reads a slide deck slide by slide, with its speaker notes', async () => {
    const result = await extractor.extract({
      bytes: await deck(),
      contentType: null,
      fileName: 'rush-plan.pptx',
    });
    expect(result).toEqual({
      status: 'ok',
      sections: [
        {
          heading: null,
          page: null,
          text: 'Slide 1: Rush plan\nWeek one: open house\nNotes: Book the lawn by Friday.\n\nSlide 2: Budget',
        },
      ],
    });
  });

  it('skips a zip that is no Office file it reads', async () => {
    await expect(
      extractor.extract({
        bytes: DOCX,
        contentType: XLSX_TYPE,
        fileName: 'budget.xlsx',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'no_text' });
    await expect(
      extractor.extract({
        bytes: DOCX,
        contentType: 'application/zip',
        fileName: 'photos.zip',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'unsupported_type' });
  });

  it('reads plain text and CSV', async () => {
    await expect(
      extractor.extract({
        bytes: text('Quiet hours start at 11.'),
        contentType: 'text/plain',
        fileName: 'house-rules.txt',
      }),
    ).resolves.toEqual({
      status: 'ok',
      sections: [
        { heading: null, page: null, text: 'Quiet hours start at 11.' },
      ],
    });
    const csv = await extractor.extract({
      bytes: text('name,amount\nFormal,1200'),
      contentType: null,
      fileName: 'budget.csv',
    });
    expect(csv.status).toBe('ok');
  });

  it('skips an image, and binary bytes that call themselves text', async () => {
    await expect(
      extractor.extract({
        bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        contentType: 'image/png',
        fileName: 'composite.png',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'unsupported_type' });
    await expect(
      extractor.extract({
        bytes: new Uint8Array([0x41, 0x00, 0x42, 0x00]),
        contentType: 'text/plain',
        fileName: 'notes.txt',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'unsupported_type' });
  });

  it('skips an empty text file, and anything over the upload limit', async () => {
    await expect(
      extractor.extract({
        bytes: text('  \n '),
        contentType: 'text/plain',
        fileName: 'empty.txt',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'no_text' });
    await expect(
      extractor.extract({
        bytes: new Uint8Array(EXTRACT_MAX_BYTES + 1),
        contentType: 'application/pdf',
        fileName: 'huge.pdf',
      }),
    ).resolves.toEqual({ status: 'skipped', reason: 'too_large' });
  });
});
