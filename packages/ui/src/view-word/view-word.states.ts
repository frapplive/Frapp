import type { viewWordLook } from "./view-word.look";
import type { ShownWordSaid } from "./view-word.model";

type Part = keyof typeof viewWordLook.parts;
const DRAWS: Part[] = ["word", "words", "chevron"];

/** Every way the word reads, and what a screen reader hears of it. */
export const viewWordStates: Record<
  string,
  { props: ShownWordSaid; draws: Part[]; says: string }
> = {
  "the view you are in": {
    props: { words: "Schedule", label: "Calendar views", track: "View" },
    draws: DRAWS,
    says: "Calendar views, Schedule",
  },
  "narrowed by a filter": {
    props: { words: "Unread", lit: true, label: "Channels", track: "Channels" },
    draws: DRAWS,
    says: "Channels, Unread",
  },
  "a long one": {
    props: {
      words: "Philanthropy committee and its volunteers",
      label: "Lists",
      track: "Lists",
    },
    draws: DRAWS,
    says: "Lists, Philanthropy committee and its volunteers",
  },
};
