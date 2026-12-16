import { clearLocalNotification, presentLocalNotification } from "./push";

/**
 * A local notice of which at most one is ever on the phone: the study
 * pause's (#1065) and the recording's "Recording paused" (#8045). Posting
 * replaces the one showing; clearing takes it down. Every call is best
 * effort: a missing notice is a member who has to open the app to notice,
 * and a throw would roll back whatever the notice was about.
 *
 * The id is module state, held here rather than in a screen, because a post
 * fires as the app backgrounds and a clear as it foregrounds, a mount
 * boundary no screen's state reliably survives.
 *
 * The generation is bumped **synchronously** by every post and every clear.
 * Posting is asynchronous and the id only exists once it resolves, so a
 * clear issued while a post is in flight would find no id, do nothing, and
 * let the notice land afterwards with nothing left to remove it. It is
 * claimed before the first `await`: an earlier version of the study pause
 * claimed it after awaiting the withdraw, by which time the clear had come
 * and gone. A clear during a post supersedes it, and the post either never
 * happens or withdraws itself.
 */
export function singleLocalNotice() {
  let outstandingId: string | null = null;
  let generation = 0;

  /** Removes the outstanding notice, if any. Does not bump the generation. */
  async function withdraw(): Promise<void> {
    const id = outstandingId;
    if (!id) return;
    outstandingId = null;
    try {
      await clearLocalNotification(id);
    } catch {
      // Already gone, or the module is unavailable.
    }
  }

  return {
    async post(notice: Parameters<typeof presentLocalNotification>[0]) {
      const mine = ++generation;
      // Never stack: a second post replaces the first.
      await withdraw();
      if (mine !== generation) return;
      let id: string | null = null;
      try {
        id = await presentLocalNotification(notice);
      } catch {
        return;
      }
      if (!id) return;
      if (mine !== generation) {
        // Superseded while the post was in flight: withdraw it.
        try {
          await clearLocalNotification(id);
        } catch {
          // Best effort.
        }
        return;
      }
      outstandingId = id;
    },
    async clear() {
      // Synchronous, before any await: a post still in flight has to see
      // itself superseded.
      generation += 1;
      await withdraw();
    },
    /** Test seam: this is process state. */
    reset() {
      outstandingId = null;
      generation = 0;
    },
  };
}
