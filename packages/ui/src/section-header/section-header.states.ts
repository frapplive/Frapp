import type { sectionHeaderLook } from "./section-header.look";
import type { SectionHeaderProps } from "./section-header.model";

type Part = keyof typeof sectionHeaderLook.parts;

const folds = { onFoldedChange: () => {} };

/** Every heading there can be, and the parts both drawings must show. */
export const sectionHeaderStates: Record<
  string,
  {
    props: SectionHeaderProps;
    draws: Part[];
    symbols?: string[];
    /** The words of its action, which each app draws as its own link. */
    action?: string;
    /** What its plus adds, which each app draws as its own `AddButton`. */
    add?: string;
  }
> = {
  "a part of a page": {
    props: { title: "Tasks", size: "title" },
    draws: ["frame", "head", "name", "title"],
  },
  "a shelf of rows": {
    props: { title: "Chapter officers", size: "label", count: 9 },
    draws: ["frame", "head", "name", "title", "count"],
  },
  "with what is in it": {
    props: { title: "People", size: "title", count: "4 people · 1 done" },
    draws: ["frame", "head", "name", "title", "count"],
  },
  "with something to do": {
    props: { title: "Tasks", size: "title", count: 5, countTone: "warn" },
    draws: ["frame", "head", "name", "title", "count"],
  },
  "with what is new": {
    props: {
      title: "Notifications",
      size: "title",
      count: 3,
      countTone: "unread",
    },
    draws: ["frame", "head", "name", "title"],
  },
  "With an action": {
    props: { title: "Members", size: "label", count: 12 },
    draws: ["frame", "head", "name", "title", "count"],
    action: "Message all",
  },
  "with a plus to add one": {
    props: { title: "Files", size: "title", count: 7 },
    draws: ["frame", "head", "name", "title", "count"],
    symbols: ["plus"],
    add: "Upload files",
  },
  "open, and folds": {
    props: { title: "House", size: "label", ...folds },
    draws: ["frame", "head", "name", "title"],
    symbols: ["expand"],
  },
  "folded away": {
    props: { title: "House", size: "label", folded: true, ...folds },
    draws: ["frame", "head", "name", "title"],
    symbols: ["open"],
  },
};
