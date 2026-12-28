import type { ConversationRowProps } from "./conversation-row.model";

export const conversationRowStates: Record<string, ConversationRowProps> = {
  "with something new": {
    title: "Maya Kim",
    line: "See you at the house at 7",
    unread: "2 unread direct messages",
  },
  "your last message sent": {
    title: "Sam Lee",
    line: "You: bring the banner",
    status: "sent",
  },
  "your last message read": {
    title: "Ravi Shah",
    line: "You: done",
    status: "read",
  },
  "a hidden one": { title: "Formal ride", line: null },
};
