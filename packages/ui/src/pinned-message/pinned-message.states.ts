import type { PinnedMessageProps } from "./pinned-message.model";

const JORDAN = { name: "Jordan Hale", src: null, tint: null };

/** Each pin, and whether its reader may take it off. */
export const pinnedMessageStates: Record<
  string,
  {
    props: Pick<PinnedMessageProps, "author" | "day" | "pinned">;
    unpins?: true;
  }
> = {
  "a pin, and who pinned it": {
    props: {
      author: JORDAN,
      day: "November 22",
      pinned: "Pinned by Maya Kim · November 23",
    },
  },
  "one its reader can unpin": {
    props: {
      author: JORDAN,
      day: "November 22",
      pinned: "Pinned by you · November 23",
    },
    unpins: true,
  },
  "one with no name for who pinned it, from a long name": {
    props: {
      author: { ...JORDAN, name: "Alexandria Montgomery-Featherstone" },
      day: "September 30, 2025",
      pinned: "Pinned October 1",
    },
  },
};
