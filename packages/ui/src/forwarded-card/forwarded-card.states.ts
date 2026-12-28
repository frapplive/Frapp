import type { ForwardedCardProps } from "./forwarded-card.model";

type Part = "frame" | "type" | "instead" | "byline" | "author" | "files";
export const forwardedCardStates: Record<
  string,
  { props: Omit<ForwardedCardProps, "children">; draws: Part[] }
> = {
  "a message from a channel, with files": {
    props: {
      type: "Forwarded",
      author: "Jordan Hale",
      when: "Yesterday at 4:12 PM",
      channel: "intramurals",
      files: "2 files",
    },
    draws: ["frame", "type", "byline", "author", "files"],
  },
  "one whose channel isn't said": {
    props: { type: "Forwarded", author: "Maya Kim", when: "Today at 9:03 AM" },
    draws: ["frame", "type", "byline", "author"],
  },
  "one that has been deleted": {
    props: {
      type: "Forwarded",
      author: "Maya Kim",
      instead: "The original message was deleted.",
    },
    draws: ["frame", "type", "instead"],
  },
};
