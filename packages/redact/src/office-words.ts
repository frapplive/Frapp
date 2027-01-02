import { strFromU8, unzipSync } from "fflate";

/** One part of an Office file larger than this is skipped, not unpacked. */
const MAX_PART_BYTES = 8 * 1024 * 1024;

/** Where each kind keeps its words, first page or slide first. */
const PARTS: Record<string, RegExp> = {
  docx: /^word\/document\.xml$/,
  pptx: /^ppt\/slides\/slide[1-4]\.xml$/,
  xlsx: /^xl\/(?:sharedStrings|workbook)\.xml$/,
};

/** Files that are only text. */
const PLAIN = new Set(["txt", "md", "markdown", "csv"]);

/**
 * The first words of a file with no pages to draw: what a Word, PowerPoint or
 * Excel file, or a text file, opens with. Blank for one that can't be read, an
 * old .doc or .ppt among them, which is then known by its name alone.
 */
export function openingWords(
  bytes: Uint8Array,
  extension: string,
  max: number,
): string {
  const kind = extension.toLowerCase();
  if (PLAIN.has(kind)) {
    // Four bytes at most to a character.
    return tidy(new TextDecoder().decode(bytes.subarray(0, max * 4)), max);
  }
  const parts = PARTS[kind];
  if (!parts) return "";
  try {
    const files = unzipSync(bytes, {
      filter: (file) =>
        parts.test(file.name) && file.originalSize <= MAX_PART_BYTES,
    });
    const words = Object.keys(files)
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      .map((name) => xmlWords(strFromU8(files[name]!)))
      .join("\n");
    return tidy(words, max);
  } catch {
    return "";
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** The text runs of an Office part, one line to a paragraph. */
function xmlWords(xml: string): string {
  return xml
    .replace(/<\/(?:\w+:)?(?:p|si)>|<(?:\w+:)?br\b[^>]*>/g, "\n")
    .replace(/<sheet\b[^>]*\bname="([^"]*)"[^>]*>/g, "$1\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name: string) => {
      if (!name.startsWith("#")) return ENTITIES[name] ?? whole;
      const code = /^#x/i.test(name)
        ? parseInt(name.slice(2), 16)
        : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    });
}

function tidy(text: string, max: number): string {
  return text
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim()
    .slice(0, max);
}
