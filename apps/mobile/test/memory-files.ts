/**
 * `expo-file-system` held in memory, for a spec that copies, reads and writes
 * real bytes (a chat video made ready, `lib/chat/chat-video.ts`). The shared
 * mock in `vitest.setup.ts` holds none.
 *
 *   vi.mock("expo-file-system", async () =>
 *     (await import("@/test/memory-files")).memoryFileSystem,
 *   );
 */
type Held = { bytes: Uint8Array; changed: number };

const held = new Map<string, Held>();

const uriOf = (parts: (string | { uri: string })[]): string =>
  parts
    .map((part) => (typeof part === "string" ? part : part.uri))
    .reduce(
      (all, part) =>
        all ? `${all.replace(/\/+$/, "")}/${part.replace(/^\/+/, "")}` : part,
      "",
    );

/** Puts a file on the phone. */
export function putMemoryFile(
  uri: string,
  bytes: Uint8Array = new Uint8Array(),
  changed: number = Date.now(),
): void {
  held.set(uri, { bytes: Uint8Array.from(bytes), changed });
}

export const memoryFile = (uri: string): Uint8Array | null =>
  held.get(uri)?.bytes ?? null;

export const memoryFiles = (): string[] => [...held.keys()].sort();

export function resetMemoryFiles(): void {
  held.clear();
}

class MemoryHandle {
  offset = 0;
  constructor(private readonly uri: string) {}
  private get file(): Held {
    const file = held.get(this.uri);
    if (!file) throw new Error("No such file");
    return file;
  }
  get size(): number {
    return this.file.bytes.byteLength;
  }
  readBytes(length: number): Uint8Array {
    const read = this.file.bytes.slice(this.offset, this.offset + length);
    this.offset += read.byteLength;
    return read;
  }
  writeBytes(bytes: Uint8Array): void {
    const file = this.file;
    const end = this.offset + bytes.byteLength;
    if (end > file.bytes.byteLength) {
      const longer = new Uint8Array(end);
      longer.set(file.bytes);
      file.bytes = longer;
    }
    file.bytes.set(bytes, this.offset);
    file.changed = Date.now();
    this.offset = end;
  }
  close(): void {}
}

class MemoryFile {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = uriOf(parts);
  }
  get exists(): boolean {
    return held.has(this.uri);
  }
  get size(): number {
    return held.get(this.uri)?.bytes.byteLength ?? 0;
  }
  get modificationTime(): number | null {
    return held.get(this.uri)?.changed ?? null;
  }
  create(): void {
    putMemoryFile(this.uri);
  }
  delete(): void {
    if (!held.delete(this.uri)) throw new Error("No such file");
  }
  async copy(to: MemoryFile): Promise<void> {
    const from = held.get(this.uri);
    if (!from) throw new Error("No such file");
    putMemoryFile(to.uri, from.bytes);
  }
  async move(to: MemoryFile): Promise<void> {
    await this.copy(to);
    held.delete(this.uri);
    this.uri = to.uri;
  }
  open(): MemoryHandle {
    if (!held.has(this.uri)) throw new Error("No such file");
    return new MemoryHandle(this.uri);
  }
}

class MemoryDirectory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = uriOf(parts);
  }
  get exists(): boolean {
    return true;
  }
  create(): void {}
  list(): (MemoryFile | MemoryDirectory)[] {
    const inside = `${this.uri.replace(/\/+$/, "")}/`;
    return [...held.keys()]
      .filter((uri) => uri.startsWith(inside))
      .map((uri) => new MemoryFile(uri));
  }
}

export const memoryFileSystem = {
  File: MemoryFile,
  Directory: MemoryDirectory,
  FileMode: { ReadOnly: "r", ReadWrite: "rw" },
  Paths: {
    cache: new MemoryDirectory("file:///cache/"),
    document: new MemoryDirectory("file:///document/"),
  },
};
