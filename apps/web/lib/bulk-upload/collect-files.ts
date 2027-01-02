/**
 * Turns a drop or a picker selection into the files an upload takes: Backwork's
 * (#3499) or a Documents folder import's (#2242). Folders are walked
 * recursively and each file keeps the path it had under what was dropped
 * ({@link relativePath}). The operating system's own files (.DS_Store and the
 * like) are dropped without a word.
 */
export type CollectedFiles = {
  files: File[];
  /** Names of files and folders the browser couldn't read (permissions, moved mid-drop). */
  unreadable: string[];
};

/**
 * Files a folder carries for the operating system, never for the person:
 * Finder's `.DS_Store` and `._` resource forks, Windows' `Thumbs.db` and
 * `desktop.ini`. Picking or dropping a folder brings them along unseen.
 */
function isSystemFile(file: { name: string }): boolean {
  const name = file.name.toLowerCase();
  return (
    name === ".ds_store" ||
    name.startsWith("._") ||
    name === "thumbs.db" ||
    name === "desktop.ini"
  );
}

export const collectFromList = (list: Iterable<File>): CollectedFiles => ({
  files: [...list].filter((file) => !isSystemFile(file)),
  unreadable: [],
});

/** The slice of the File System entry API a drop exposes. */
type Entry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (file: File) => void, fail: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      ok: (entries: Entry[]) => void,
      fail: (err: unknown) => void,
    ) => void;
  };
};

type DropItem = {
  kind: string;
  webkitGetAsEntry?: () => Entry | null;
  getAsFile: () => File | null;
};

/**
 * Reads every file under the dropped items. Entries must be taken from the
 * items synchronously, before the first `await`: the browser empties the
 * `DataTransfer` once the drop handler yields.
 */
export async function collectFromDrop(
  items: ArrayLike<DropItem>,
): Promise<CollectedFiles> {
  const entries: Entry[] = [];
  const looseFiles: File[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.kind !== "file") continue;
    const entry = item.webkitGetAsEntry?.() ?? null;
    if (entry) entries.push(entry);
    else {
      const file = item.getAsFile();
      if (file) looseFiles.push(file);
    }
  }

  const all: File[] = [...looseFiles];
  const unreadable: string[] = [];
  for (const entry of entries) {
    await walk(entry, all, unreadable);
  }
  // A stable order, so a folder of exams queues the way it reads on disk.
  all.sort((a, b) =>
    relativePath(a).localeCompare(relativePath(b), undefined, {
      numeric: true,
    }),
  );
  return { ...collectFromList(all), unreadable };
}

const PATH_KEY = "__frappPath";

/**
 * Where the file sat under what was picked or dropped, folders and name
 * ("Treasurer/2025/Budget.xlsx"): the path a folder drop walked, else the
 * browser's `webkitRelativePath` for a folder picked with the picker, else
 * the bare name for a file on its own.
 */
export function relativePath(file: File): string {
  const tagged = (file as File & { [PATH_KEY]?: string })[PATH_KEY];
  // `webkitRelativePath` is "" for a file picked or dropped on its own.
  return tagged ?? (file.webkitRelativePath || file.name);
}

/** One unreadable entry is named and left out; it never sinks the whole drop. */
async function walk(
  entry: Entry,
  out: File[],
  unreadable: string[],
  prefix = "",
): Promise<void> {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((ok) =>
      entry.file!(ok, () => ok(null)),
    );
    if (!file) {
      unreadable.push(entry.name);
      return;
    }
    Object.defineProperty(file, PATH_KEY, { value: path });
    out.push(file);
    return;
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    // `readEntries` returns at most a batch (100 in Chrome) per call; keep
    // reading until it comes back empty.
    for (;;) {
      const batch = await new Promise<Entry[] | null>((ok) =>
        reader.readEntries(ok, () => ok(null)),
      );
      if (batch === null) {
        unreadable.push(entry.name);
        break;
      }
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, out, unreadable, path);
    }
  }
}
