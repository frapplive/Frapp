/**
 * The way back to a thread's newest message once the reader is back in
 * history, shared by the phone (`apps/mobile/lib/chat/use-jump-to-latest.ts`)
 * and the web (`apps/web/lib/chat/use-jump-to-latest.ts`). Each client owns its
 * own scroll geometry (the phone's list is inverted, the web's is not); what
 * counts as "something new landed below you" and what the control reads are
 * the same on both, so they live here.
 */

/** The control's accessible name, by whether something new landed below. */
export function jumpToLatestLabel(hasNew: boolean): string {
  return hasNew ? "New messages. Jump to latest" : "Jump to latest";
}
