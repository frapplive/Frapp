import { DOMParser, type Element } from '@xmldom/xmldom';
import JSZip from 'jszip';
import type { CorpusSection } from '#domain/utils/corpus-chunker';

/**
 * Reads the words out of the two zip-based Office formats mammoth does not:
 * Excel workbooks (.xlsx, and every Google Sheet a Drive sync copies, which
 * it exports as .xlsx) and PowerPoint decks (.pptx). Both are zips of XML,
 * so this unzips the parts it needs and reads their text; it runs no
 * formula, macro or external link, and fetches nothing.
 *
 * A spreadsheet is read row by row. When a row near the top is a header
 * (two or more short, distinct cells of words), every row below it is
 * written as "Header: value" pairs, so a passage that holds row 14 still
 * says which column is the assignee and which the day, wherever the chunker
 * cuts. A deck is read slide by slide, its speaker notes after each slide's
 * own text.
 *
 * It runs in the API process, so memory is bounded before anything is
 * built (#6667 review): a DOM costs some 75 times its XML, so the sheets,
 * shared strings and styles, which can run to tens of megabytes, are
 * scanned as text, never parsed into a tree; only the small structural
 * parts (the workbook, relationships, slides) are, each under its own cap.
 */

/** All the XML one file may unpack to; past it, the file is too large. */
const MAX_UNPACKED_BYTES = 32 * 1024 * 1024;
/** Maximum ZIP entries scanned before rejecting an archive as too large. */
const MAX_ZIP_ENTRIES = 1_000;
/** One part parsed into a tree; a larger one makes the file too large. */
const MAX_TREE_PART_BYTES = 2 * 1024 * 1024;
/**
 * The words one file may come to: the extractor's own limit
 * (`EXTRACT_MAX_CHARS`), checked here while reading, on the text as it will
 * be written (each cell with its column's name), so a huge sheet stops
 * early instead of being built whole and refused after.
 */
const MAX_TEXT_CHARS = 1_500_000;
/** Excel's last column, XFD. A cell past it is not a real one. */
const MAX_COLUMN = 16_383;
/** Excel's last day, 9999-12-31. A larger date-styled number is shown as typed. */
const MAX_SERIAL_DAY = 2_958_465;

export class OfficeFileTooLarge extends Error {}

/**
 * Streams every entry in a ZIP archive and rejects with `OfficeFileTooLarge`
 * if the entry count exceeds `maxEntries` or the cumulative inflated bytes
 * exceed `maxBytes`, without trusting ZIP header sizes or buffering entries
 * in memory.
 */
export async function assertZipUnpackedWithinLimit(
  bytes: Uint8Array,
  maxBytes = MAX_UNPACKED_BYTES,
  maxEntries = MAX_ZIP_ENTRIES,
): Promise<void> {
  const pkg = await Package.open(bytes, maxBytes, maxEntries);
  await pkg.verifyAllEntries();
}

/** Every descendant with this local name, whatever its namespace prefix. */
function all(parent: Element | null | undefined, name: string): Element[] {
  if (!parent) return [];
  return Array.from(parent.getElementsByTagNameNS('*', name));
}

function first(parent: Element | null | undefined, name: string) {
  return all(parent, name)[0] ?? null;
}

/**
 * A small part as a tree. xmldom reads no DTD and resolves no external
 * entity. A damaged, empty or BOM-led part that xmldom refuses reads as
 * absent, so one bad part costs its own words and not the file's.
 */
function parse(xml: string): Element | null {
  try {
    const doc = new DOMParser({ onError: () => undefined }).parseFromString(
      xml.replace(/^\uFEFF/, ''),
      'text/xml',
    );
    return doc.documentElement;
  } catch {
    return null;
  }
}

class Package {
  private unpacked = 0;

  private constructor(
    private readonly zip: JSZip,
    private readonly maxBytes: number,
  ) {}

  static async open(
    bytes: Uint8Array,
    maxBytes = MAX_UNPACKED_BYTES,
    maxEntries = MAX_ZIP_ENTRIES,
  ): Promise<Package> {
    const zip = await JSZip.loadAsync(bytes);
    if (Object.values(zip.files).length > maxEntries) {
      throw new OfficeFileTooLarge();
    }
    return new Package(zip, maxBytes);
  }

  has(path: string): boolean {
    return this.zip.file(path) !== null;
  }

  /** A small structural part as a tree, or null when it is not there. */
  async xml(path: string): Promise<Element | null> {
    const text = await this.text(path, MAX_TREE_PART_BYTES);
    return text === null ? null : parse(text);
  }

  /**
   * Streams one entry, counting actual inflated bytes against `partMax` and
   * the package's cumulative `maxBytes`, stopping immediately if either is
   * exceeded.
   */
  private streamEntry(
    file: JSZip.JSZipObject,
    partMax: number,
    onChunk?: (chunk: Buffer) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let part = 0;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        if (error !== undefined) reject(error);
        else resolve();
      };
      const stream = file.nodeStream('nodebuffer') as NodeJS.ReadableStream & {
        pause(): void;
        destroy?(): void;
      };
      stream.on('data', (chunk: Buffer) => {
        if (settled) return;
        part += chunk.length;
        this.unpacked += chunk.length;
        if (part > partMax || this.unpacked > this.maxBytes) {
          stream.pause();
          stream.destroy?.();
          finish(new OfficeFileTooLarge());
          return;
        }
        onChunk?.(chunk);
      });
      stream.on('error', (error: unknown) =>
        finish(error instanceof Error ? error : new Error(String(error))),
      );
      stream.on('end', () => finish());
    });
  }

  /** Streams every non-directory entry without buffering to enforce `maxBytes`. */
  async verifyAllEntries(): Promise<void> {
    for (const entry of Object.values(this.zip.files)) {
      if (entry.dir) continue;
      await this.streamEntry(entry, this.maxBytes);
    }
  }

  /**
   * A part's text, counted as it inflates, against the file's total and
   * `partMax`: a few kilobytes of zip can unpack to gigabytes, so the read
   * stops at the limit rather than after.
   */
  async text(
    path: string,
    partMax = MAX_UNPACKED_BYTES,
  ): Promise<string | null> {
    const file = this.zip.file(path);
    if (!file) return null;
    const chunks: Buffer[] = [];
    await this.streamEntry(file, partMax, (chunk) => chunks.push(chunk));
    return Buffer.concat(chunks)
      .toString('utf8')
      .replace(/^\uFEFF/, '');
  }

  /** A part's relationships, id to the target's path inside the zip. */
  async rels(partPath: string): Promise<Map<string, string>> {
    const slash = partPath.lastIndexOf('/');
    const dir = partPath.slice(0, slash + 1);
    const name = partPath.slice(slash + 1);
    const root = await this.xml(`${dir}_rels/${name}.rels`);
    const map = new Map<string, string>();
    for (const rel of all(root, 'Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (!id || !target || rel.getAttribute('TargetMode') === 'External') {
        continue;
      }
      map.set(id, resolvePath(dir, target));
    }
    return map;
  }
}

/** A relationship target, relative to its part's folder or absolute. */
function resolvePath(dir: string, target: string): string {
  const parts = (target.startsWith('/') ? target.slice(1) : dir + target)
    .split('/')
    .filter((part) => part !== '' && part !== '.');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

const RELATIONSHIPS_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The `r:id` of a sheet or slide entry, whatever prefix the writer chose. */
function relIdOf(entry: Element): string | null {
  return (
    entry.getAttribute('r:id') ?? entry.getAttributeNS(RELATIONSHIPS_NS, 'id')
  );
}

/** Text runs (`t`) in reading order, skipping phonetic guides (`rPh`). */
function runText(parent: Element): string {
  return all(parent, 't')
    .filter((t) => (t.parentNode as Element | null)?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');
}

// ─── Scanning XML as text ───────────────────────────────────────────────
//
// The sheet parts are simple, machine-written XML: elements, attributes in
// double or single quotes, and the five entities plus character references.
// These read them in one pass with no tree. A tag may carry a namespace
// prefix (`x:row`), which is allowed and ignored.

const P = '(?:[\\w.-]+:)?';

const elementPatterns = new Map<string, RegExp>();
const attrPatterns = new Map<string, RegExp>();

/**
 * Each `<name ...>inner</name>` (or `<name .../>`, inner ''), in order. The
 * inner text never runs past the next `<name`, so a part with unclosed tags
 * costs one pass, not one pass per tag.
 */
function* elements(
  xml: string,
  name: string,
): Generator<{ attrs: string; inner: string }> {
  let pattern = elementPatterns.get(name);
  if (!pattern) {
    const open = `<${P}${name}(?=[\\s/>])`;
    pattern = new RegExp(
      `${open}([^>]*?)(?:/>|>((?:(?!${open})[\\s\\S])*?)</${P}${name}>)`,
      'g',
    );
    elementPatterns.set(name, pattern);
  }
  for (const match of xml.matchAll(pattern)) {
    yield { attrs: match[1] ?? '', inner: match[2] ?? '' };
  }
}

/** One attribute's value from an element's attribute text. */
function attr(attrs: string, name: string): string | null {
  let pattern = attrPatterns.get(name);
  if (!pattern) {
    pattern = new RegExp(
      `(?:^|\\s)${P}${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    );
    attrPatterns.set(name, pattern);
  }
  const match = pattern.exec(attrs);
  return match ? decode(match[1] ?? match[2] ?? '') : null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** XML's entities and character references, as their characters. */
export function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, ref: string) => {
    if (ref[0] !== '#') return NAMED_ENTITIES[ref] ?? whole;
    const code =
      ref[1] === 'x' || ref[1] === 'X'
        ? parseInt(ref.slice(2), 16)
        : parseInt(ref.slice(1), 10);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : '';
  });
}

/** The text runs (`t`) inside some XML, leaving out phonetic guides. */
function scannedRuns(inner: string): string {
  const visible = inner.replace(
    new RegExp(`<${P}rPh\\b[\\s\\S]*?</${P}rPh>`, 'g'),
    '',
  );
  let text = '';
  for (const t of elements(visible, 't')) text += decode(t.inner);
  return text;
}

// ─── Spreadsheets ───────────────────────────────────────────────────────

/** Excel's built-in number formats that show a date or a time. */
const BUILT_IN_DATE_FORMATS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57,
]);

/** A custom format code shows a date when it has d, m or y outside quotes and brackets. */
export function isDateFormatCode(code: string): boolean {
  const bare = code
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\\./g, '');
  return /[dmy]/i.test(bare) && !/^[#0.,%\s]*$/.test(bare);
}

/** Which cell styles (`s`) show their number as a date or time. */
export function dateStyles(styles: string | null): Set<number> {
  const dated = new Set<number>();
  if (!styles) return dated;
  const customDate = new Set<number>();
  for (const format of elements(styles, 'numFmt')) {
    if (isDateFormatCode(attr(format.attrs, 'formatCode') ?? '')) {
      customDate.add(Number(attr(format.attrs, 'numFmtId')));
    }
  }
  const cellXfs = elements(styles, 'cellXfs').next().value;
  if (!cellXfs) return dated;
  let index = 0;
  for (const xf of elements(cellXfs.inner, 'xf')) {
    const id = Number(attr(xf.attrs, 'numFmtId') ?? 0);
    if (BUILT_IN_DATE_FORMATS.has(id) || customDate.has(id)) dated.add(index);
    index += 1;
  }
  return dated;
}

/**
 * An Excel serial day as words: "2026-09-02", with the time when it has one,
 * or only the time for a time of day ("7:30 PM" stored as 0.3125). Day 60 is
 * the 1900 leap day Excel counts and the calendar does not. Null for a
 * number no date can be, which is then shown as typed.
 */
export function serialDateText(
  serial: number,
  date1904: boolean,
): string | null {
  if (!Number.isFinite(serial) || serial < 0 || serial > MAX_SERIAL_DAY) {
    return null;
  }
  let whole = Math.floor(serial);
  let seconds = Math.round((serial - whole) * 86_400);
  if (seconds === 86_400) {
    whole += 1;
    seconds = 0;
  }
  const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  if (whole === 0 && seconds > 0) return `${hh}:${mm}`;
  const day1900 = date1904 ? whole + 1462 : whole;
  const epoch = Date.UTC(1899, 11, day1900 >= 60 ? 30 : 31);
  const day = new Date(epoch + day1900 * 86_400_000).toISOString().slice(0, 10);
  return seconds === 0 ? day : `${day} ${hh}:${mm}`;
}

/** "AB12" to its 0-based column, 27; null with no letters or past XFD. */
export function columnOf(ref: string | null): number | null {
  const letters = /^([A-Z]{1,3})(?![A-Z])/i.exec(ref ?? '')?.[1];
  if (!letters) return null;
  let col = 0;
  for (const ch of letters.toUpperCase()) {
    col = col * 26 + ch.charCodeAt(0) - 64;
  }
  return col - 1 <= MAX_COLUMN ? col - 1 : null;
}

/** Inside a cell, a blank line would split one row into two passages. */
function cellWords(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

interface SheetContext {
  shared: string[];
  dated: Set<number>;
  date1904: boolean;
}

/** A row's filled cells, by column, left to right. */
export type SheetRow = Array<[column: number, value: string]>;

function cellValue(attrs: string, inner: string, context: SheetContext) {
  const type = attr(attrs, 't');
  if (type === 'inlineStr') return scannedRuns(inner);
  const v = elements(inner, 'v').next().value;
  const raw = v ? decode(v.inner) : '';
  if (raw === '') return '';
  if (type === 's') return context.shared[Number(raw)] ?? '';
  if (type === 'b') return raw === '1' ? 'TRUE' : 'FALSE';
  if (type === 'str' || type === 'e' || type === 'd') return raw;
  if (context.dated.has(Number(attr(attrs, 's') ?? 0))) {
    return serialDateText(Number(raw), context.date1904) ?? raw;
  }
  return raw;
}

/** Rows read between yields to the event loop, which serves members too. */
const ROWS_PER_YIELD = 2_000;
/** What a cell adds to the text beside its words: its column's name, " · ". */
const CELL_OVERHEAD = 16;

/** One sheet's filled rows. Stops the file once its words pass the limit. */
async function sheetRows(
  xml: string,
  context: SheetContext,
  budget: { chars: number },
): Promise<SheetRow[]> {
  const rows: SheetRow[] = [];
  let read = 0;
  for (const row of elements(xml, 'row')) {
    read += 1;
    if (read % ROWS_PER_YIELD === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    const cells = new Map<number, string>();
    let next = 0;
    for (const cell of elements(row.inner, 'c')) {
      const ref = attr(cell.attrs, 'r');
      const col = ref === null ? next : columnOf(ref);
      if (col === null) continue;
      next = col + 1;
      const value = cellWords(cellValue(cell.attrs, cell.inner, context));
      if (!value) continue;
      cells.set(col, value);
      budget.chars += value.length + CELL_OVERHEAD;
      if (budget.chars > MAX_TEXT_CHARS) throw new OfficeFileTooLarge();
    }
    if (cells.size > 0) {
      rows.push([...cells.entries()].sort((a, b) => a[0] - b[0]));
    }
  }
  return rows;
}

/** Rows a header may sit below: a title line or two over the table. */
const HEADER_SEARCH_ROWS = 5;
/** A column name is short; a longer cell is data. */
const HEADER_CELL_MAX = 60;

/**
 * Two or more short, distinct cells, none a bare number. A year is a column
 * name too ("Item | 2025 | 2026").
 */
function looksLikeHeader(row: SheetRow): boolean {
  const names = row.map(([, value]) => value);
  return (
    names.length >= 2 &&
    new Set(names).size === names.length &&
    names.every(
      (cell) =>
        cell.length <= HEADER_CELL_MAX &&
        !cell.includes('\n') &&
        (/^(19|20)\d\d$/.test(cell) || !/^-?[\d.,$%\s]+$/.test(cell)),
    )
  );
}

/** The sheet's rows as words: "Task: Sweep · Assignee: Alex · Day: Monday". */
export function sheetText(rows: SheetRow[]): string {
  if (rows.length === 0) return '';
  // The first header-like row near the top, with rows under it to name. Rows
  // above it ("Fall 2026 housing tasks") are kept as they are.
  const at = rows
    .slice(0, HEADER_SEARCH_ROWS)
    .findIndex((row, index) => index < rows.length - 1 && looksLikeHeader(row));
  const header = at === -1 ? null : new Map(rows[at]);
  const above = at === -1 ? [] : rows.slice(0, at);
  const body = at === -1 ? rows : rows.slice(at + 1);
  const plain = (row: SheetRow) => row.map(([, value]) => value).join(' | ');
  const lines = body.map((row) =>
    header
      ? row
          .map(([col, value]) => {
            const name = header.get(col);
            return name ? `${name}: ${value}` : value;
          })
          .join(' · ')
      : plain(row),
  );
  const columns = header ? `Columns: ${[...header.values()].join(', ')}` : null;
  // Each row is its own paragraph, so the chunker never cuts one in half.
  return [...above.map(plain), columns, ...lines].filter(Boolean).join('\n\n');
}

export async function readSpreadsheet(
  bytes: Uint8Array,
): Promise<CorpusSection[]> {
  const pkg = await Package.open(bytes);
  const workbookPath = 'xl/workbook.xml';
  const workbook = await pkg.xml(workbookPath);
  if (!workbook) return [];
  const rels = await pkg.rels(workbookPath);
  const relTargets = [...rels.values()];
  const date1904 = ['1', 'true'].includes(
    first(workbook, 'workbookPr')?.getAttribute('date1904') ?? '',
  );

  const sharedPath = relTargets.find((p) => /sharedStrings\.xml$/i.test(p));
  const sharedXml = sharedPath ? await pkg.text(sharedPath) : null;
  const shared = sharedXml
    ? [...elements(sharedXml, 'si')].map((si) => scannedRuns(si.inner))
    : [];
  const stylesPath = relTargets.find((p) => /styles\.xml$/i.test(p));
  const dated = dateStyles(stylesPath ? await pkg.text(stylesPath) : null);
  const context: SheetContext = { shared, dated, date1904 };

  const sheets = all(first(workbook, 'sheets'), 'sheet');
  const sections: CorpusSection[] = [];
  const budget = { chars: 0 };
  for (const sheet of sheets) {
    // A "very hidden" sheet can only be shown by a macro: workings, not text.
    if (sheet.getAttribute('state') === 'veryHidden') continue;
    const relId = relIdOf(sheet);
    const path = relId ? rels.get(relId) : undefined;
    const xml = path ? await pkg.text(path) : null;
    if (!xml) continue;
    const text = sheetText(await sheetRows(xml, context, budget));
    if (!text) continue;
    sections.push({
      heading: sheets.length > 1 ? sheet.getAttribute('name') : null,
      page: null,
      text,
    });
  }
  return sections;
}

// ─── Slide decks ────────────────────────────────────────────────────────

/** A slide part's paragraphs, one line each. */
function slideLines(root: Element | null): string[] {
  return all(root, 'p')
    .map((p) => runText(p).trim())
    .filter(Boolean);
}

export async function readSlides(bytes: Uint8Array): Promise<CorpusSection[]> {
  const pkg = await Package.open(bytes);
  const presentationPath = 'ppt/presentation.xml';
  const presentation = await pkg.xml(presentationPath);
  if (!presentation) return [];
  const rels = await pkg.rels(presentationPath);

  const slides: string[] = [];
  let number = 0;
  let chars = 0;
  for (const id of all(first(presentation, 'sldIdLst'), 'sldId')) {
    const relId = relIdOf(id);
    const path = relId ? rels.get(relId) : undefined;
    if (!path || !pkg.has(path)) continue;
    number += 1;
    // A hidden slide is skipped in a show, but its words are still the deck's.
    const lines = slideLines(await pkg.xml(path));
    const notesPath = [...(await pkg.rels(path)).values()].find((p) =>
      /notesSlide\d*\.xml$/i.test(p),
    );
    // Notes slides repeat the slide's number in a placeholder; one line of
    // only digits is that, not a note.
    const notes = notesPath
      ? slideLines(await pkg.xml(notesPath)).filter(
          (line) => !/^\d+$/.test(line),
        )
      : [];
    const body = [
      ...lines,
      ...(notes.length ? [`Notes: ${notes.join(' ')}`] : []),
    ];
    if (body.length === 0) continue;
    const slide = `Slide ${number}: ${body.join('\n')}`;
    chars += slide.length;
    if (chars > MAX_TEXT_CHARS) throw new OfficeFileTooLarge();
    slides.push(slide);
  }
  return slides.length
    ? [{ heading: null, page: null, text: slides.join('\n\n') }]
    : [];
}
