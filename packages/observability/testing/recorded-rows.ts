import { vi } from "vitest";
import { clientRow } from "../src/client-row";
import { createRecorder, setRecorder } from "../src/recorder";
import type { ClientRow } from "../src/row";

/** Longer than any row waits before it is sent, a quiet one's too. */
const ALL_SENT_MS = 12 * 60_000;

/**
 * The app's real recorder on an empty device, for a spec on fake timers. What
 * it answers with is what the API reads off its posts: a row the API would drop
 * fails there. `broke` hears an error the recorder kept from the app. Take it
 * off again with `setRecorder(null)`.
 */
export function recordRows() {
  const disk = new Map<string, string>();
  const sent: unknown[] = [];
  const broke = vi.fn<(error: unknown) => void>();
  let ids = 0;
  const recorder = createRecorder({
    store: {
      getAllKeys: () => [...disk.keys()],
      getItem: (key) => disk.get(key) ?? null,
      setItem: (key, value) => disk.set(key, value),
      removeItem: (key) => disk.delete(key),
    },
    newId: () => `0c000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    onBroken: broke,
  });
  recorder.connect({
    account: "member",
    chapter: "0c000000-0000-4000-8000-0000000000c1",
    optedOut: false,
    post: async ({ rows }) => {
      sent.push(...rows);
      return 204;
    },
  });
  setRecorder(recorder);
  const read = (rows: unknown[]): ClientRow[] =>
    rows.map((row) => clientRow(row)!);
  const onDisk = (): unknown[] =>
    [...disk.values()].flatMap((text) => JSON.parse(text) as unknown[]);
  return {
    recorder,
    broke,
    /** Every row, once all of them have gone. */
    rows: async (): Promise<ClientRow[]> => {
      await vi.advanceTimersByTimeAsync(ALL_SENT_MS);
      return read(sent);
    },
    /** Those so far, with no time passing: the app is left for a moment. */
    soFar: async (): Promise<ClientRow[]> => {
      recorder.away();
      await vi.advanceTimersByTimeAsync(0);
      recorder.back();
      const all = read([...sent, ...onDisk()]);
      // One may be sent, and not off the disk yet.
      return [...new Map(all.map((row) => [row.id, row])).values()];
    },
  };
}
