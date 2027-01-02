import { BACKWORK_UPLOAD_WORDS as W, putSignedUpload } from "@repo/hooks";
import type { BackworkDevice, BackworkFile } from "@repo/hooks/backwork-batch";
import { MemberFacingError } from "@repo/hooks/error-copy";
import { MAX_BACKWORK_UPLOAD_BYTES, inspectUploadFile } from "@repo/validation";
import type { PdfDocument } from "@/frapp/ui/pdf";
import {
  relativePath,
  type CollectedFiles,
} from "@/lib/bulk-upload/collect-files";
import { sha256Hex } from "@/lib/bulk-upload/hash";

/** A file on the upload page: one from this device, or a saved draft's. */
export type WebBackworkFile = BackworkFile & {
  from: { file: File } | { draftId: string };
};

/** An open PDF, and how to say it isn't being read any more. */
type OpenedFile = { doc: PdfDocument; close: () => void };

export type WebBackworkDevice = BackworkDevice<WebBackworkFile> & {
  /** Its pages, to draw. */
  open(file: WebBackworkFile): Promise<OpenedFile>;
  /** A file that is only text, to show. */
  text(file: WebBackworkFile): Promise<string>;
};

/** PDFs kept open with nobody reading them, for the next to ask. */
const KEPT_OPEN = 4;

const isPhoto = ({ contentType }: BackworkFile) =>
  contentType.startsWith("image/");
/** Its pages are drawn here, so names can be covered on them. */
export const hasPages = (file: BackworkFile) =>
  file.contentType === "application/pdf" || isPhoto(file);

/** What only a file being read needs, which is most of the page's weight. */
const importPdfWork = async () => {
  const [redact, pdf] = await Promise.all([
    import("@repo/redact"),
    import("@/frapp/ui/pdf"),
  ]);
  return { ...redact, ...pdf };
};
let pdfWork: ReturnType<typeof importPdfWork> | null = null;
const loadPdfWork = () => {
  pdfWork ??= importPdfWork();
  // One that didn't load is asked for again.
  pdfWork.catch(() => (pdfWork = null));
  return pdfWork;
};

/**
 * Reads, covers and sends Backwork's files in this tab
 * (`spec/behavior/backwork.md` § Names on scans). A covered page is drawn and
 * burned in here, and its original bytes go nowhere.
 */
export function webBackworkDevice({
  roster,
  draftFileUrl,
}: {
  /** The chapter's names, to find in the files and keep out of the sort. */
  roster: () => Promise<readonly string[]>;
  draftFileUrl: (draftId: string) => Promise<string>;
}): WebBackworkDevice {
  /** A draft's file as it was first fetched, which its boxes are drawn on. */
  const fetched = new WeakMap<WebBackworkFile, Promise<Blob>>();
  const blobOf = (file: WebBackworkFile): Promise<Blob> => {
    const { from } = file;
    if ("file" in from) return Promise.resolve(from.file);
    const before = fetched.get(file);
    if (before) return before;
    const blob = (async () => {
      const answer = await fetch(await draftFileUrl(from.draftId));
      if (!answer.ok) throw new Error(`The file answered ${answer.status}`);
      return answer.blob();
    })();
    fetched.set(file, blob);
    blob.catch(() => fetched.delete(file));
    return blob;
  };
  const bytesOf = async (file: WebBackworkFile) =>
    new Uint8Array(await (await blobOf(file)).arrayBuffer());

  const load = async (file: WebBackworkFile): Promise<PdfDocument> => {
    const { loadPdf, photoToPdf } = await loadPdfWork();
    const bytes = isPhoto(file)
      ? await photoToPdf(await blobOf(file))
      : await bytesOf(file);
    try {
      return await loadPdf(bytes);
    } catch {
      throw new MemberFacingError("Damaged or password-protected");
    }
  };
  const shelf = new Shelf(load);
  const reading = async <T>(
    file: WebBackworkFile,
    read: (doc: PdfDocument) => Promise<T>,
  ): Promise<T> => {
    const { doc, close } = await shelf.open(file);
    try {
      return await read(doc);
    } finally {
      close();
    }
  };

  return {
    open: (file) => shelf.open(file),
    text: async (file) => (await blobOf(file)).text(),

    async read(file, { maxWords, signal }) {
      const { leaveOutNames, namePatterns, openingWords, readDocument } =
        await loadPdfWork();
      const names = await roster();
      const bytes = await bytesOf(file);
      const whole = {
        hash: await sha256Hex(bytes),
        path: leaveOutNames(file.path, names),
      };
      if (hasPages(file)) {
        try {
          const read = await reading(file, (doc) =>
            readDocument(doc, namePatterns(names), { maxWords, signal }),
          );
          return { ...whole, ...read };
        } catch (error) {
          // A photo this browser can't draw (HEIC, most often) goes up as it is.
          if (signal.aborted || !isPhoto(file)) throw error;
        }
      }
      const extension = file.name.split(".").pop() ?? "";
      const words = openingWords(bytes, extension, maxWords);
      return {
        ...whole,
        pages: null,
        found: {},
        words: leaveOutNames(words, names),
      };
    },

    async picture(file, page) {
      const { pageToRead } = await loadPdfWork();
      return reading(file, (doc) => pageToRead(doc, page));
    },

    async cover(file, boxes, options) {
      const { coverDocument } = await loadPdfWork();
      const bytes = await reading(file, (doc) =>
        coverDocument(doc, boxes, options),
      );
      return {
        body: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        size: bytes.length,
        hash: await sha256Hex(bytes),
      };
    },

    original: blobOf,

    put: ({ signedUrl, body, contentType, signal }) =>
      putSignedUpload({
        signedUrl,
        body: body as Blob,
        contentType,
        signal,
        upsert: true,
        describeRejection: () => "It didn't upload.",
      }),

    stored: ({ id, name, contentType }) => ({
      name,
      path: name,
      // Known once it is fetched, and asked of no draft.
      size: 0,
      contentType,
      from: { draftId: id },
    }),

    forget: (file) => shelf.forget(file),
  };
}

/** The PDFs that are open. Each holds its whole file in pdf.js's worker. */
class Shelf {
  private readonly held = new Map<
    WebBackworkFile,
    { doc: Promise<PdfDocument>; readers: number }
  >();

  constructor(
    private readonly load: (file: WebBackworkFile) => Promise<PdfDocument>,
  ) {}

  async open(file: WebBackworkFile): Promise<OpenedFile> {
    const held = this.held.get(file) ?? { doc: this.load(file), readers: 0 };
    held.readers += 1;
    // Last in the line to be closed.
    this.held.delete(file);
    this.held.set(file, held);
    try {
      const doc = await held.doc;
      let reading = true;
      const close = () => {
        if (!reading) return;
        reading = false;
        held.readers -= 1;
        if (this.held.get(file) !== held && held.readers === 0) destroy(doc);
        this.tidy(KEPT_OPEN);
      };
      return { doc, close };
    } catch (error) {
      held.readers -= 1;
      if (this.held.get(file) === held) this.held.delete(file);
      throw error;
    }
  }

  forget(file: WebBackworkFile): void {
    const held = this.held.get(file);
    if (!held) return;
    this.held.delete(file);
    if (held.readers === 0) void held.doc.then(destroy, () => undefined);
  }

  private tidy(keep: number): void {
    const idle = [...this.held].filter(([, { readers }]) => readers === 0);
    for (const [file] of idle.slice(0, Math.max(0, idle.length - keep))) {
      this.forget(file);
    }
  }
}

const destroy = (doc: PdfDocument) =>
  void loadPdfWork().then(({ destroyPdf }) => destroyPdf(doc));

type TurnedAway = keyof (typeof W)["turnedAway"];

/** What was picked or dropped, and what Backwork doesn't take of it. */
export function sortPicked({ files, unreadable }: CollectedFiles): {
  files: WebBackworkFile[];
  turnedAway: { name: string; reason: string }[];
} {
  const taken: WebBackworkFile[] = [];
  const turnedAway: { name: string; reason: string }[] = [];
  const turnAway = (name: string, why: TurnedAway) =>
    turnedAway.push({ name, reason: W.turnedAway[why] });
  for (const name of unreadable) turnAway(name, "unreadable");
  for (const file of files) {
    const seen = inspectUploadFile("backwork", file, MAX_BACKWORK_UPLOAD_BYTES);
    if (!seen.ok) turnAway(file.name, seen.reason);
    else {
      taken.push({
        name: file.name,
        path: relativePath(file),
        size: file.size,
        contentType: seen.contentType,
        from: { file },
      });
    }
  }
  return { files: taken, turnedAway };
}
