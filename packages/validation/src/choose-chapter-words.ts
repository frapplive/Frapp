/**
 * Which chapter to open (Cutover 4.4, #6562): the words of the new Frapp's
 * chapter list for a member of several with none chosen, web's
 * `choose-chapter-page.tsx` and the phone's `choose-chapter-screen.tsx`.
 * One home, so the two can't drift apart.
 */

import { firstNameOf } from "./name-parts";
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

/** The old chapter list, drawn as doors on a street. */
export const CHAPTER_STREET_WORDS = {
  eyebrow: "Your chapters",
  /** "Where to, Jordan?" */
  title: (name: string | null | undefined) => {
    const first = firstNameOf(name);
    return first ? `Where to, ${first}?` : "Where to?";
  },
  members: (count: number) => `${count} ${count === 1 ? "member" : "members"}`,
  /** "12 new": unread across the chapter's channels. */
  unread: (count: number) => `${count} new`,
  open: (chapter: string) => `Open ${chapter}`,
  another: "Join another chapter",
} as const;
