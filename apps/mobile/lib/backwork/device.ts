import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { throwIfAborted } from "@repo/api-sdk/abort";
import type { BackworkDevice, BackworkFile } from "@repo/hooks/backwork-batch";
import { MemberFacingError, canRetryUpload } from "@repo/hooks/error-copy";
import { recordUpload } from "@repo/hooks/upload-record";
import type { PageSize } from "@repo/redact/page-asks";
import { fileExtension } from "@repo/validation";
import { putFile } from "@/lib/chat/attachment-upload";
import { readerHtml } from "@/lib/pdf-viewer/viewer-html";
import { againOnReturn } from "@/lib/return-from-background";
import { downloadRemoteFile, forgetRemoteFiles } from "@/lib/share-remote-file";
import { loadWebView } from "@/lib/webview";
import { CantOpenError, PageLostError, type BackworkReader } from "./reader";

/** A file on the upload page: picked on this phone, or a saved draft's. */
export type PhoneFile = BackworkFile & {
  /** What the page that reads it calls it. */
  key: string;
  /** Where it is on this phone, or how to ask for a link to it. */
  from: { uri: string } | { link: () => Promise<string> };
};

export type PhoneDevice = BackworkDevice<PhoneFile> & {
  /** Each of its pages' size. */
  pages(file: PhoneFile, signal: AbortSignal): Promise<PageSize[]>;
  /** A page to look at, as an image's address. */
  page(file: PhoneFile, number: number, signal: AbortSignal): Promise<string>;
  /** A file that is only text, to show. */
  text(file: PhoneFile): Promise<string>;
  /** Lets go of everything it holds. */
  close(): void;
};

const FOLDER = "backwork-upload";
/** Three bytes are four characters, so each piece is base64 of its own. */
const PIECE_BYTES = 3 * 128 * 1024;
/** Files the page works on side by side, and the most it keeps open. */
const WORKING = 2;
const KEPT_OPEN = 3;
/** With nothing asked of it for this long, the page goes, and its memory. */
const REST_MS = 60_000;

const CANT_OPEN =
  "This PDF couldn't be opened. It may be damaged or password-protected.";

const isPhoto = ({ contentType }: BackworkFile) =>
  contentType.startsWith("image/");
/** Its pages can be drawn here, so names can be covered on them. */
export const hasPages = (file: BackworkFile) =>
  file.contentType === "application/pdf" || isPhoto(file);

/** Whether this build can read a file at all (`lib/webview.ts`). */
const canReadBackwork = (): boolean =>
  loadWebView() !== null && readerHtml() !== null;

let keys = 0;
export const pickedFile = ({
  uri,
  ...file
}: BackworkFile & { uri: string }): PhoneFile => ({
  ...file,
  key: `picked-${++keys}`,
  from: { uri },
});

async function hashOf(uri: string): Promise<string> {
  const digest = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    await new File(uri).bytes(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const sizeOf = async (uri: string): Promise<number> => {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? info.size : 0;
};

const erase = (uri: string) =>
  void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);

/**
 * Reads, covers and sends Backwork's files on this phone
 * (`spec/behavior/backwork.md` § Names on scans), in a page nobody sees
 * (`BackworkReader`). A covered page is drawn and burned in there, and the
 * original's bytes go nowhere.
 */
export function phoneBackworkDevice({
  reader,
  roster,
  draftFileUrl,
}: {
  reader: BackworkReader;
  /** The chapter's names, to find in the files and keep out of the sort. */
  roster: () => Promise<string[]>;
  draftFileUrl: (draftId: string) => Promise<string>;
}): PhoneDevice {
  /** A draft's file as it was first fetched, which its boxes are drawn on. */
  const fetched = new Map<string, Promise<string>>();
  const local = (file: PhoneFile): Promise<string> => {
    const { from, key, name } = file;
    if ("uri" in from) return Promise.resolve(from.uri);
    const before = fetched.get(key);
    if (before) return before;
    const uri = (async () => {
      const url = await from.link();
      const got = await downloadRemoteFile({ key, url, name }, FOLDER);
      if (!got) throw new Error("The file didn't download.");
      return got.uri;
    })();
    fetched.set(key, uri);
    uri.catch(() => fetched.delete(key));
    return uri;
  };

  const sendBytes = async (on: number, file: PhoneFile) => {
    const uri = await local(file);
    const size = await sizeOf(uri);
    for (let at = 0; at < size; at += PIECE_BYTES) {
      const part = await FileSystem.readAsStringAsync(uri, {
        encoding: "base64",
        position: at,
        length: Math.min(PIECE_BYTES, size - at),
      });
      await reader.bytes(on, file.key, part.replace(/\s+/g, ""));
    }
  };

  /** The files open on the page, the one used longest ago first. */
  const shelf = new Map<string, { sizes: Promise<PageSize[]>; uses: number }>();
  let rest: ReturnType<typeof setTimeout> | undefined;
  reader.onGone = () => shelf.clear();

  const letGo = (key: string) => {
    shelf.delete(key);
    reader.drop(key);
  };
  const tidy = () => {
    const idle = [...shelf].filter(([, { uses }]) => uses === 0);
    for (const [key] of idle.slice(0, Math.max(0, shelf.size - KEPT_OPEN))) {
      letGo(key);
    }
    clearTimeout(rest);
    if (working === 0) rest = setTimeout(reader.leave, REST_MS);
  };

  let working = 0;
  const line: (() => void)[] = [];
  /**
   * Work on the page, a few at a time but for a file someone is looking at.
   * Once more when the page ran out of memory, as it does with others open.
   */
  const work = async <T>(
    job: (on: number) => Promise<T>,
    { signal, now = false }: { signal: AbortSignal; now?: boolean },
  ): Promise<T> => {
    while (!now && working >= WORKING) {
      await new Promise<void>((start) => line.push(start));
    }
    working += 1;
    clearTimeout(rest);
    const once = async () => {
      throwIfAborted(signal);
      return job(await reader.open());
    };
    try {
      return await once().catch((error: unknown) => {
        if (error instanceof PageLostError) return once();
        throw error;
      });
    } finally {
      working -= 1;
      line.shift()?.();
      tidy();
    }
  };

  const withPages = <T>(
    file: PhoneFile,
    job: (on: number, sizes: PageSize[]) => Promise<T>,
    options: { signal: AbortSignal; now?: boolean },
  ): Promise<T> =>
    work(async (on) => {
      const held = shelf.get(file.key) ?? {
        sizes: sendBytes(on, file).then(() =>
          reader.ask(on, "open", { file: file.key, photo: isPhoto(file) }),
        ),
        uses: 0,
      };
      held.uses += 1;
      shelf.delete(file.key);
      shelf.set(file.key, held);
      try {
        const sizes = await held.sizes.catch((error: unknown) => {
          // Asked for afresh the next time.
          if (shelf.get(file.key) === held) letGo(file.key);
          throw error;
        });
        return await job(on, sizes);
      } finally {
        held.uses -= 1;
      }
    }, options);

  /** Each file's covered copy, from when it is made until it is sent. */
  const covers = new Map<string, string>();
  const eraseCover = (key: string) => {
    const uri = covers.get(key);
    if (uri && covers.delete(key)) erase(uri);
  };

  return {
    async read(file, { maxWords, signal }) {
      if (!canReadBackwork()) {
        throw new MemberFacingError("Update Frapp to add backwork here.");
      }
      const names = await roster();
      const hash = await hashOf(await local(file));
      const sorted = { names, path: file.path, maxWords };
      if (hasPages(file)) {
        try {
          const read = await withPages(
            file,
            (on) =>
              reader.ask(on, "read", { file: file.key, ...sorted }, { signal }),
            { signal },
          );
          return { hash, ...read };
        } catch (error) {
          if (!(error instanceof CantOpenError)) throw error;
          if (!isPhoto(file)) throw new MemberFacingError(CANT_OPEN);
          // A photo the page can't draw goes up as it is.
        }
      }
      const said = await work(
        async (on) => {
          await sendBytes(on, file);
          return reader.ask(
            on,
            "words",
            { file: file.key, extension: fileExtension(file.name), ...sorted },
            { signal },
          );
        },
        { signal },
      );
      return { hash, pages: null, found: {}, ...said };
    },

    picture: (file, page, signal) =>
      withPages(
        file,
        (on) => reader.ask(on, "picture", { file: file.key, page }, { signal }),
        { signal },
      ),

    cover: (file, boxes, { smaller, signal }) =>
      withPages(
        file,
        async (on) => {
          const uri = `${FileSystem.cacheDirectory}${FOLDER}-${file.key}-${Date.now()}.pdf`;
          try {
            await reader.ask(
              on,
              "cover",
              { file: file.key, boxes, smaller },
              {
                signal,
                onPart: (part) =>
                  FileSystem.writeAsStringAsync(uri, part, {
                    encoding: "base64",
                    append: true,
                  }),
              },
            );
            const [size, hash] = [await sizeOf(uri), await hashOf(uri)];
            eraseCover(file.key);
            covers.set(file.key, uri);
            return { body: uri, size, hash };
          } catch (error) {
            erase(uri);
            throw error;
          }
        },
        { signal },
      ),

    original: local,

    async put({ signedUrl, body, contentType, signal }) {
      const uri = body as string;
      try {
        await againOnReturn(
          () =>
            recordUpload(() =>
              putFile(signedUrl, uri, contentType, { signal }),
            ),
          { worthAnother: canRetryUpload, signal },
        );
      } finally {
        for (const [key, cover] of covers) if (cover === uri) eraseCover(key);
      }
    },

    stored: ({ id, name, contentType }) => ({
      name,
      path: name,
      // Known once it is fetched, and asked of no draft.
      size: 0,
      contentType,
      key: `draft-${id}`,
      from: { link: () => draftFileUrl(id) },
    }),

    forget(file) {
      if (shelf.has(file.key)) letGo(file.key);
      eraseCover(file.key);
      if ("uri" in file.from) erase(file.from.uri);
      else if (fetched.delete(file.key)) {
        void forgetRemoteFiles(FOLDER, file.key);
      }
    },

    pages: (file, signal) =>
      withPages(file, async (_, sizes) => sizes, { signal, now: true }),

    page: (file, page, signal) =>
      withPages(
        file,
        async (on) => {
          const jpeg = await reader.ask(
            on,
            "show",
            { file: file.key, page },
            { signal },
          );
          return `data:image/jpeg;base64,${jpeg}`;
        },
        { signal, now: true },
      ),

    text: async (file) => FileSystem.readAsStringAsync(await local(file)),

    close() {
      clearTimeout(rest);
      reader.leave();
    },
  };
}
