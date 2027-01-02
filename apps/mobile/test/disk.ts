import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { vi } from "vitest";

/**
 * The phone's files, held in memory: what a spec puts in `files` is what the
 * file system reads, and what is written and deleted shows there.
 */
export function inMemoryDisk(): Map<string, string> {
  const files = new Map<string, string>();
  const fs = vi.mocked(FileSystem);
  fs.getInfoAsync.mockImplementation(async (uri) => {
    const held = files.get(uri);
    return (
      held === undefined
        ? { exists: false }
        : { exists: true, size: held.length }
    ) as never;
  });
  fs.readAsStringAsync.mockImplementation(async (uri, options) => {
    const { position = 0, length, encoding } = options ?? {};
    const bytes = Buffer.from(files.get(uri) ?? "", "latin1");
    const part = bytes.subarray(
      position,
      length === undefined ? undefined : position + length,
    );
    return part.toString(encoding === "base64" ? "base64" : "latin1");
  });
  fs.writeAsStringAsync.mockImplementation(async (uri, data, options) => {
    const { encoding, append } = (options ?? {}) as {
      encoding?: string;
      append?: boolean;
    };
    const bytes = Buffer.from(data, encoding === "base64" ? "base64" : "utf8");
    files.set(
      uri,
      (append ? (files.get(uri) ?? "") : "") + bytes.toString("latin1"),
    );
  });
  fs.deleteAsync.mockImplementation(async (uri) => void files.delete(uri));
  Object.assign(File.prototype, {
    async bytes(this: { uri: string }) {
      return new Uint8Array(Buffer.from(files.get(this.uri) ?? "", "latin1"));
    },
  });
  return files;
}
