import Dexie, { type Table } from "dexie";

/**
 * Where a browser keeps a meeting's recording while it is made and until the
 * server has it (#8011): each second of audio is written down as it comes, so
 * a tab that closes, a browser that crashes or a laptop that dies leaves
 * everything up to its last second or two.
 *
 * Its own database: chat's holds unsent words and is never swept, this one is
 * swept by the recorder (`RecorderDevice.purge`). A recording's name is a
 * random id and says nothing of whose it is; `localStorage` does
 * (`@repo/hooks/recorder-store`), and the recorder reads only its own member's.
 */
export const RECORDER_DB_NAME = "frapp-meeting-recorder";

export interface AudioFile {
  uri: string;
  mimeType: string;
  bytes: number;
  /** How long the audio written so far runs. */
  seconds: number;
}

interface AudioPiece {
  uri: string;
  /** Where in the file the piece starts, in bytes. */
  offset: number;
  data: ArrayBuffer;
}

class RecorderDB extends Dexie {
  files!: Table<AudioFile, string>;
  pieces!: Table<AudioPiece, [string, number]>;

  constructor() {
    super(RECORDER_DB_NAME);
    this.version(1).stores({ files: "uri", pieces: "[uri+offset]" });
  }
}

/** One connection, whichever hold of the recorder it serves. */
let connection: RecorderDB | null = null;

export interface AudioStore {
  /** The file as far as it is written down, or null when there is none. */
  get: (uri: string) => AudioFile | null;
  create: (uri: string, mimeType: string) => Promise<void>;
  /**
   * Adds a piece to the end, in the order asked. After one fails, the file
   * ends there: a later piece would leave a hole nothing could play past.
   */
  append: (uri: string, data: Blob, seconds: number) => Promise<void>;
  /** Every piece asked for so far is written, or has failed. */
  settled: () => Promise<void>;
  /** The bytes `from` (inclusive) to `to` (exclusive). */
  read: (uri: string, from: number, to: number) => Promise<Blob>;
  remove: (uri: string) => void;
  /** Removes every file but these. */
  purge: (keep: readonly string[]) => void;
}

/**
 * Opens the store and reads which files it holds, so the questions the
 * recorder asks in the middle of something (is it there, how large) are
 * answered at once. Only the tab that holds the recorder opens it
 * (`tab-hold.ts`), so what was read stays true.
 */
export async function openAudioStore(): Promise<AudioStore> {
  const db = (connection ??= new RecorderDB());
  const files = new Map<string, AudioFile>();
  for (const file of await db.files.toArray()) files.set(file.uri, file);
  const broken = new Set<string>();
  /** One write at a time, in the order asked. */
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const next = queue.then(run);
    queue = next.catch(() => undefined);
    return next;
  };
  const forget = (uris: readonly string[]) => {
    for (const uri of uris) files.delete(uri);
    // Best effort: whatever is left is swept the next time the recorder opens.
    void inTurn(() =>
      db.transaction("rw", db.files, db.pieces, async () => {
        for (const uri of uris) {
          await db.files.delete(uri);
          await db.pieces
            .where("[uri+offset]")
            .between([uri, Dexie.minKey], [uri, Dexie.maxKey])
            .delete();
        }
      }),
    ).catch(() => undefined);
  };

  return {
    get: (uri) => files.get(uri) ?? null,

    create: (uri, mimeType) =>
      inTurn(async () => {
        const file = { uri, mimeType, bytes: 0, seconds: 0 };
        await db.files.put(file);
        files.set(uri, file);
      }),

    append: (uri, data, seconds) =>
      inTurn(async () => {
        const before = files.get(uri);
        if (!before || broken.has(uri)) return;
        try {
          const bytes = await data.arrayBuffer();
          const after = {
            ...before,
            bytes: before.bytes + bytes.byteLength,
            seconds,
          };
          await db.transaction("rw", db.files, db.pieces, async () => {
            await db.pieces.put({ uri, offset: before.bytes, data: bytes });
            await db.files.put(after);
          });
          files.set(uri, after);
        } catch (error) {
          broken.add(uri);
          throw error;
        }
      }),

    settled: () => queue.then(() => undefined),

    async read(uri, from, to) {
      // The piece `from` falls in starts at or before it.
      const first = await db.pieces
        .where("[uri+offset]")
        .between([uri, Dexie.minKey], [uri, from], true, true)
        .last();
      const start = first?.offset ?? 0;
      const pieces = await db.pieces
        .where("[uri+offset]")
        .between([uri, start], [uri, to], true, false)
        .toArray();
      return new Blob(pieces.map((piece) => piece.data)).slice(
        from - start,
        to - start,
      );
    },

    remove: (uri) => forget([uri]),

    purge: (keep) => {
      const gone = [...files.keys()].filter((uri) => !keep.includes(uri));
      if (gone.length > 0) forget(gone);
    },
  };
}
