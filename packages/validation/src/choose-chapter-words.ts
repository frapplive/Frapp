/**
 * Which chapter to open (Cutover 4.4, #6562): the words of the new Frapp's
 * chapter list for a member of several with none chosen, web's
 * `choose-chapter-page.tsx` and the phone's `choose-chapter-screen.tsx`.
 * One home, so the two can't drift apart.
 */

import { SHELL_WORDS, SWITCH_CHAPTER_FAILED } from "./shell-places";

export const CHOOSE_CHAPTER_WORDS = {
  title: "Open a chapter",
  /** A switch that didn't take (offline, say): a retry can work. */
  failed: SWITCH_CHAPTER_FAILED,
  /**
   * A switch the server refused (403): the member was removed from that
   * chapter, so a retry can't work and the list is read again without it.
   */
  refused:
    "You can't open that chapter because you're no longer a member of it. Pick another chapter.",
  /** The phone's way to another chapter: joining, or founding one. */
  another: "Join or start another",
  signOut: SHELL_WORDS.signOut,
} as const;
