/**
 * How many file uploads this phone is sending right now: every PUT to a
 * signed upload URL goes through `putFile` in `lib/chat/attachment-upload.ts`
 * (chat photos and files, documents, profile photos, the chapter logo,
 * service proof), which counts itself here.
 *
 * The Restart to update pill reads it (`lib/updates/update-ready.ts`, #7103):
 * a restart drops a PUT in flight, so the pill steps aside until the upload
 * is done. A meeting recording's upload has its own guard,
 * `isMeetingRecorderBusy`.
 */

let inFlight = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Count `work` as an upload until it settles, and hand back its result. */
export async function trackUpload<T>(work: () => Promise<T>): Promise<T> {
  inFlight += 1;
  emit();
  try {
    return await work();
  } finally {
    inFlight -= 1;
    emit();
  }
}

/** Uploads in flight now. */
export function uploadsInFlight(): number {
  return inFlight;
}

/** Called whenever the count changes; returns the unsubscribe. */
export function subscribeUploadsInFlight(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
