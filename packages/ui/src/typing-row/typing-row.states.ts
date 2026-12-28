import type { TypingRowProps } from "./typing-row.model";

type Part = "row" | "pill" | "dot" | "words" | "name";
const DOTS: Part[] = ["pill", "dot", "dot", "dot"];
const jordan = { id: "jordan", name: "Jordan Hale", src: null };
const maya = { id: "maya", name: "Maya Kim", src: null };

export const typingRowStates: Record<
  string,
  { props: TypingRowProps; draws: Part[] }
> = {
  nobody: { props: { line: null, faces: [] }, draws: ["row"] },
  "one of them": {
    props: {
      faces: [jordan],
      line: {
        spoken: "Jordan Hale is typing",
        parts: [
          { text: "Jordan Hale", name: true },
          { text: " is typing", name: false },
        ],
      },
    },
    draws: ["row", ...DOTS, "words", "name"],
  },
  "two of them": {
    props: {
      faces: [jordan, maya],
      line: {
        spoken: "Jordan and Maya are typing",
        parts: [
          { text: "Jordan", name: true },
          { text: " and ", name: false },
          { text: "Maya", name: true },
          { text: " are typing", name: false },
        ],
      },
    },
    draws: ["row", ...DOTS, "words", "name", "name"],
  },
  "in a conversation of two": {
    props: {
      faces: [jordan],
      line: {
        spoken: "Jordan Hale is typing",
        parts: [
          { text: "Jordan Hale", name: true },
          { text: " is typing", name: false },
        ],
      },
      named: false,
    },
    draws: ["row", ...DOTS],
  },
};
