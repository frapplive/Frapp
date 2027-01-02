import type { OutboxDisk, OutboxRow } from "../adapters";

/**
 * Spec-only storage for `createOutbox`, with a switch for a full device, which
 * refuses every write and goes on answering with what it had.
 */
export function deviceDisk(...rows: OutboxRow[]) {
  const saved = new Map(rows.map((row) => [row.clientId, row]));
  const device = { full: false, unreadable: false };
  const write = (change: () => void) => {
    if (device.full) throw new Error("No space left on device");
    change();
  };
  const read = () => {
    if (device.unreadable) throw new Error("Can't be read");
    return [...saved.values()];
  };
  const disk: OutboxDisk = {
    put: async (row) => write(() => saved.set(row.clientId, { ...row })),
    remove: async (clientId) => write(() => saved.delete(clientId)),
    get: async (clientId) => read().find((row) => row.clientId === clientId),
    listQueued: async () => read().filter((row) => row.status === "queued"),
    listForChannel: async (channelId) =>
      read().filter((row) => row.channelId === channelId),
    listWithFiles: async () => read().filter((row) => !!row.files),
    clearDraft: async () => undefined,
  };
  return { disk, saved, device };
}
