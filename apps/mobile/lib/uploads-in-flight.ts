/**
 * How many file uploads this phone has in flight: the mint, the PUT and the
 * preview copy (`uploadPickedImage` in `lib/chat/attachment-upload.ts`, which
 * every photo and file upload goes through), and, where the upload is filed
 * by a write right after, that write too: a profile photo or chapter logo's
 * confirm, a document's, an album's add, a minutes file's.
 *
 * The Restart to update pill reads it (`lib/updates/update-ready.ts`, #7103),
 * and so does the restart on return (`lib/updates/use-resume-updates.ts`):
 * a restart would drop the upload or leave its bytes unfiled, so both wait
 * until it settles. Counts nest, so a flow that wraps an upload
 * stays counted across both. A meeting recording's upload has its own guard,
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
