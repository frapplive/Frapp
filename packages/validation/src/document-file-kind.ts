import { contentTypeByExtension, fileExtension } from "./upload-allowlists";

/**
 * A chapter document file's format group (#3938, #3959): the File type
 * filter, search, the web viewer and Ask's `find_documents` (#6666) all read
 * it from here, so a file is never a slide deck in one and a PDF in another.
 * A meeting's minutes row is no file and is grouped apart by its readers.
 */
export type DocumentFileKind =
  "pdf" | "word" | "slides" | "spreadsheet" | "image" | "other";

/**
 * The type a stored extension stands for, when a row recorded none: every
 * extension the upload allowlist binds (its widest table, `archive`, so the
 * two can't drift), plus the ones it never admitted that older rows still
 * carry, which need a group and a label too. No prototype, so a file named
 * `x.constructor` reads as unknown.
 */
const EXTENSION_TYPE: Readonly<Record<string, string>> = Object.assign(
  Object.create(null),
  contentTypeByExtension("archive"),
  {
    odt: "application/vnd.oasis.opendocument.text",
    rtf: "application/rtf",
    key: "application/vnd.apple.keynote",
    odp: "application/vnd.oasis.opendocument.presentation",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    heif: "image/heif",
    svg: "image/svg+xml",
  },
);

/** The type a file name's extension stands for, or null. */
function documentTypeFromName(name: string): string | null {
  return EXTENSION_TYPE[fileExtension(name)] ?? null;
}

/** The format group a content type is in. */
export function documentKindOfType(type: string): DocumentFileKind {
  if (type === "application/pdf") return "pdf";
  if (type.startsWith("image/")) return "image";
  if (
    type === "application/msword" ||
    type.includes("wordprocessingml") ||
    type === "application/vnd.oasis.opendocument.text" ||
    type === "application/rtf" ||
    type === "text/rtf"
  ) {
    return "word";
  }
  if (
    type === "application/vnd.ms-powerpoint" ||
    type.includes("presentationml") ||
    type === "application/vnd.oasis.opendocument.presentation" ||
    type === "application/vnd.apple.keynote" ||
    type === "application/x-iwork-keynote-sffkey"
  ) {
    return "slides";
  }
  if (
    type === "application/vnd.ms-excel" ||
    type.includes("spreadsheetml") ||
    type === "application/vnd.oasis.opendocument.spreadsheet" ||
    type === "text/csv"
  ) {
    return "spreadsheet";
  }
  return "other";
}

/**
 * The type a document file is grouped by, and the type it declared. The
 * declared type wins; the stored extension stands in only when no useful
 * type was recorded (rows filed before 2026-08-31, or a client that sent
 * `application/octet-stream`), or when the declared one is a type nothing
 * here recognises (`text/plain` on a `.csv`, an old `application/x-pdf`).
 */
export function documentFileType(doc: {
  content_type?: string | null;
  storage_path?: string | null;
}): { type: string | null; groupBy: string | null } {
  const declared =
    doc.content_type?.split(";")[0]?.trim().toLowerCase() || null;
  const type =
    declared && declared !== "application/octet-stream" ? declared : null;
  const fromName = documentTypeFromName(
    doc.storage_path?.split("/").pop() ?? "",
  );
  if (type === null) return { type: fromName, groupBy: fromName };
  if (documentKindOfType(type) === "other" && fromName) {
    return { type, groupBy: fromName };
  }
  return { type, groupBy: type };
}

/** A document file's format group ({@link documentFileType}). */
export function documentFileKind(doc: {
  content_type?: string | null;
  storage_path?: string | null;
}): DocumentFileKind {
  const { groupBy } = documentFileType(doc);
  return groupBy ? documentKindOfType(groupBy) : "other";
}

/** The Office formats Frapp turns into a PDF to show in place (#3889). */
export const OFFICE_FILE_TYPES = [
  "docx",
  "xlsx",
  "pptx",
  "doc",
  "xls",
  "ppt",
] as const;
export type OfficeFileType = (typeof OFFICE_FILE_TYPES)[number];

/**
 * Which Office format a document file is, or null for anything else. By its
 * declared type like every preview, never by the group it falls back to.
 */
export function officeFileType(
  doc: Parameters<typeof documentFileType>[0],
): OfficeFileType | null {
  const { type } = documentFileType(doc);
  return (
    OFFICE_FILE_TYPES.find((office) => EXTENSION_TYPE[office] === type) ?? null
  );
}
