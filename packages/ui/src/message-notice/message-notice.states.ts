import type { MessageNoticeProps } from "./message-notice.model";

const nothing = () => undefined;
type Part = "frame" | "goes" | "sign" | "words" | "title";

export const messageNoticeStates: Record<
  string,
  { props: MessageNoticeProps; draws: Part[] }
> = {
  "an important message further up": {
    props: {
      kind: "important",
      title: "1 important message",
      says: "Dues are due on Friday",
      goes: { label: "Jump to the important message", onPress: nothing },
      dismiss: { label: "Dismiss", onPress: nothing },
    },
    draws: ["frame", "goes", "sign", "words", "title"],
  },
  "a jump, looking": {
    props: { says: "Finding the message" },
    draws: ["frame", "words"],
  },
  "messages held back": {
    props: {
      kind: "warning",
      says: "Couldn't check who you've blocked, so some messages may be hidden.",
    },
    draws: ["frame", "sign", "words"],
  },
};
