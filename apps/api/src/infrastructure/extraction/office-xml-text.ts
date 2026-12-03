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
 * A spreadsheet is read row by row. When its first row is a header (two or
 * more cells of words), every row below is written as "Header: value" pairs,
 * so a passage that holds row 14 still says which column is the assignee
 * and which the day, wherever the chunker cuts. A deck is read slide by
 * slide, its speaker notes after each slide's own text.
 */

/** More XML than this, unpacked, is a zip bomb or not a document. */
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
/** Rows past this in one sheet are left out; the text limit decides the rest. */
const MAX_ROWS_PER_SHEET = 20_000;

export class OfficeFileTooLarge extends Error {}

/** Every descendant with this local name, whatever its namespace prefix. */
function all(parent: Element | null | undefined, name: string): Element[] {
  if (!parent) return [];
  return Array.from(parent.getElementsByTagNameNS('*', name));
}

function first(parent: Element | null | undefined, name: string) {
  return all(parent, name)[0] ?? null;
}

/** The element's direct children with this local name. */
function children(parent: Element, name: string): Element[] {
  const out: Element[] = [];
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1 && (node as Element).localName === name) {
      out.push(node as Element);
    }
  }
  return out;
}

function parse(xml: string): Element | null {
  // xmldom reads no DTD and resolves no external entity. Errors in a damaged
  // part are swallowed: what parsed is read, and an empty part reads empty.
  const doc = new DOMParser({ onError: () => undefined }).parseFromString(
    xml,
    'text/xml',
  );
  return doc.documentElement;
}

class Package {
  private unpacked = 0;

  private constructor(private readonly zip: JSZip) {}

  static async open(bytes: Uint8Array): Promise<Package> {
    return new Package(await JSZip.loadAsync(bytes));
  }

  has(path: string): boolean {
    return this.zip.file(path) !== null;
  }

  async xml(path: string): Promise<Element | null> {
    const file = this.zip.file(path);
    if (!file) return null;
    return parse(await this.inflate(file));
  }

  /**
   * One part's text, counted as it inflates: a few kilobytes of zip can
   * unpack to gigabytes, so the read stops at the limit rather than after.
   */
  private inflate(file: JSZip.JSZipObject): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      const stream = file.nodeStream('nodebuffer');
      stream.on('data', (chunk: Buffer) => {
        this.unpacked += chunk.length;
        if (this.unpacked > MAX_UNPACKED_BYTES) {
          (stream as NodeJS.ReadableStream & { pause(): void }).pause();
          reject(new OfficeFileTooLarge());
          return;
        }
        chunks.push(chunk);
      });
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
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

/** Text runs (`t`) in reading order, skipping phonetic guides (`rPh`). */
function runText(parent: Element): string {
  return all(parent, 't')
    .filter((t) => (t.parentNode as Element | null)?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');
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
async function dateStyles(pkg: Package, stylesPath: string | undefined) {
  const dated = new Set<number>();
  if (!stylesPath) return dated;
  const root = await pkg.xml(stylesPath);
  const customDate = new Set<number>();
  for (const format of all(first(root, 'numFmts'), 'numFmt')) {
    const id = Number(format.getAttribute('numFmtId'));
    if (isDateFormatCode(format.getAttribute('formatCode') ?? '')) {
      customDate.add(id);
    }
  }
  children(first(root, 'cellXfs') ?? root, 'xf').forEach((xf, index) => {
    const id = Number(xf.getAttribute('numFmtId') ?? 0);
    if (BUILT_IN_DATE_FORMATS.has(id) || customDate.has(id)) {
      dated.add(index);
    }
  });
  return dated;
}

/**
 * An Excel serial day as words: "2026-09-02", with the time when it has one.
 * Day 60 is the 1900 leap day Excel counts and the calendar does not.
 */
export function serialDateText(serial: number, date1904: boolean): string {
  const days = date1904 ? serial + 1462 : serial;
  const whole = Math.floor(days);
  const epoch = Date.UTC(1899, 11, whole >= 60 ? 30 : 31);
  const ms = epoch + whole * 86_400_000;
  const day = new Date(ms).toISOString().slice(0, 10);
  const seconds = Math.round((days - whole) * 86_400);
  if (seconds === 0 || seconds === 86_400) return day;
  const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  // A time with no day ("7:30 PM" stored as 0.3125) is only the time.
  return whole === 0 ? `${hh}:${mm}` : `${day} ${hh}:${mm}`;
}

/** "AB12" to its 0-based column, 27. */
function columnOf(ref: string | null): number | null {
  const letters = /^([A-Z]+)/i.exec(ref ?? '')?.[1];
  if (!letters) return null;
  let col = 0;
  for (const ch of letters.toUpperCase())
    col = col * 26 + ch.charCodeAt(0) - 64;
  return col - 1;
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

function cellValue(cell: Element, context: SheetContext): string {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return runText(first(cell, 'is') ?? cell);
  const raw = first(cell, 'v')?.textContent ?? '';
  if (raw === '') return '';
  if (type === 's') return context.shared[Number(raw)] ?? '';
  if (type === 'b') return raw === '1' ? 'TRUE' : 'FALSE';
  if (type === 'str' || type === 'e' || type === 'd') return raw;
  const style = Number(cell.getAttribute('s') ?? 0);
  const number = Number(raw);
  if (context.dated.has(style) && Number.isFinite(number) && number >= 0) {
    return serialDateText(number, context.date1904);
  }
  return raw;
}

/** One sheet's rows, each a list of its cells' words by column. */
function sheetRows(root: Element | null, context: SheetContext): string[][] {
  const rows: string[][] = [];
  for (const row of all(first(root, 'sheetData'), 'row')) {
    if (rows.length >= MAX_ROWS_PER_SHEET) break;
    const cells: string[] = [];
    let next = 0;
    for (const cell of children(row, 'c')) {
      const col = columnOf(cell.getAttribute('r')) ?? next;
      next = col + 1;
      const value = cellWords(cellValue(cell, context));
      if (value) cells[col] = value;
    }
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

/** Rows a header may sit below: a title line or two over the table. */
const HEADER_SEARCH_ROWS = 5;

/** A row of two or more cells, none of them a bare number. */
function looksLikeHeader(row: string[]): boolean {
  const filled = row.filter(Boolean);
  return (
    filled.length >= 2 && !filled.some((cell) => /^-?[\d.,$%]+$/.test(cell))
  );
}

/** The sheet's rows as words: "Task: Sweep · Assignee: Alex · Day: Monday". */
export function sheetText(rows: string[][]): string {
  if (rows.length === 0) return '';
  // The first header-like row near the top, with rows under it to name. Rows
  // above it ("Fall 2026 housing tasks") are kept as they are.
  const at = rows
    .slice(0, HEADER_SEARCH_ROWS)
    .findIndex((row, index) => index < rows.length - 1 && looksLikeHeader(row));
  const header = at === -1 ? null : rows[at];
  const above = at === -1 ? [] : rows.slice(0, at);
  const body = at === -1 ? rows : rows.slice(at + 1);
  const plain = (row: string[]) => row.filter(Boolean).join(' | ');
  const lines = body.map((row) => {
    if (!header) return plain(row);
    const pairs: string[] = [];
    row.forEach((value, col) => {
      if (!value) return;
      const name = header[col];
      pairs.push(name ? `${name}: ${value}` : value);
    });
    return pairs.join(' · ');
  });
  const columns = header
    ? `Columns: ${header.filter(Boolean).join(', ')}`
    : null;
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
  const sharedRoot = sharedPath ? await pkg.xml(sharedPath) : null;
  const shared = children(sharedRoot ?? workbook, 'si').map(runText);
  const dated = await dateStyles(
    pkg,
    relTargets.find((p) => /styles\.xml$/i.test(p)),
  );
  const context: SheetContext = { shared, dated, date1904 };

  const sheets = all(first(workbook, 'sheets'), 'sheet');
  const sections: CorpusSection[] = [];
  for (const sheet of sheets) {
    // A "very hidden" sheet can only be shown by a macro: workings, not text.
    if (sheet.getAttribute('state') === 'veryHidden') continue;
    const relId =
      sheet.getAttribute('r:id') ??
      sheet.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
    const path = relId ? rels.get(relId) : undefined;
    if (!path || !pkg.has(path)) continue;
    const text = sheetText(sheetRows(await pkg.xml(path), context));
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
  for (const id of all(first(presentation, 'sldIdLst'), 'sldId')) {
    const relId =
      id.getAttribute('r:id') ??
      id.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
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
    if (body.length) slides.push(`Slide ${number}: ${body.join('\n')}`);
  }
  return slides.length
    ? [{ heading: null, page: null, text: slides.join('\n\n') }]
    : [];
}
