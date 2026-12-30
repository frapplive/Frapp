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
  "someone at another chapter": {
    title: "Kai Reyes",
    face: {
      chapter: { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#7A4A2B" },
    },
    line: "Can we split the bus?",
    unread: "1 unread direct message",
  },
  "a request you sent": {
    title: "Lee Park",
    face: {
      chapter: { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#7A4A2B" },
    },
    line: "Can we borrow your grill?",
    status: "sent",
    track: "Request row",
  },
  "a request you haven't looked at": {
    title: "Kai Reyes",
    face: {
      chapter: { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#7A4A2B" },
    },
    line: "Want to split the bus?",
    unread: "New",
    track: "Request row",
  },
  "a hidden one": { title: "Formal ride", line: null },
};
