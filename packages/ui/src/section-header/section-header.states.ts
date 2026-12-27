import type { sectionHeaderLook } from "./section-header.look";
import type { SectionHeaderProps } from "./section-header.model";

type Part = keyof typeof sectionHeaderLook.parts;

const folds = { onFoldedChange: () => {} };

/** Every heading there can be, and the parts both drawings must show. */
export const sectionHeaderStates: Record<
  string,
  { props: SectionHeaderProps; draws: Part[]; symbols?: string[] }
> = {
  "a part of a page": {
    props: { title: "Tasks", size: "title" },
    draws: ["frame", "name", "title"],
  },
  "a shelf of rows": {
    props: { title: "Chapter officers", size: "label", count: 9 },
    draws: ["frame", "name", "title", "count"],
  },
  "with what is in it": {
    props: { title: "People", size: "title", count: "4 people · 1 done" },
    draws: ["frame", "name", "title", "count"],
  },
  "with something to do": {
    props: { title: "Tasks", size: "title", count: 5, countTone: "warn" },
    draws: ["frame", "name", "title", "count"],
  },
  "with what is new": {
    props: {
      title: "Notifications",
      size: "title",
      count: 3,
      countTone: "unread",
    },
    draws: ["frame", "name", "title"],
  },
  "open, and folds": {
    props: { title: "House", size: "label", ...folds },
    draws: ["frame", "name", "title"],
    symbols: ["expand"],
  },
  "folded away": {
    props: { title: "House", size: "label", folded: true, ...folds },
    draws: ["frame", "name", "title"],
    symbols: ["open"],
  },
};
