import type { ThreadRowProps } from "./thread-row.model";

const title = "Who is bringing the banner?";

export const threadRowStates: Record<string, ThreadRowProps> = {
  "under a channel": { title, last: false },
  "the last one": { title: "Formal venue", last: true },
  "with something new": {
    title,
    label: `Thread: ${title}, 2 unread replies`,
    last: false,
    state: "unread",
  },
  muted: { title, last: true, state: "muted" },
  "under a group": { title, from: "face", last: false },
  "the last under a group": { title, from: "face", last: true },
};
