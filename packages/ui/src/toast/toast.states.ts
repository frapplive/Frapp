import type { toastLook } from "./toast.look";
import type { errorToast, toast } from "./toast-store";

type Part = keyof typeof toastLook.parts;

/** What is said, and the parts and words both toasts must then draw. */
export const toastStates: Record<
  string,
  { draws: Part[]; words: string[] } & (
    | { said: Parameters<typeof toast>[0]; failed?: never }
    | { said: Parameters<typeof errorToast>[0]; failed: true }
  )
> = {
  "something done": {
    said: { line: "Deleted" },
    draws: ["box", "line"],
    words: ["Deleted"],
  },
  "with its one action": {
    said: { line: "Deleted", action: { label: "Undo", onAction: () => {} } },
    draws: ["box", "line"],
    words: ["Deleted", "Undo"],
  },
  "one that stays longer for its Undo": {
    said: {
      line: "Minutes deleted",
      long: true,
      action: { label: "Undo", onAction: () => {} },
    },
    draws: ["box", "line"],
    words: ["Minutes deleted", "Undo"],
  },
  "one that waits to be closed": {
    said: { line: "Couldn't confirm the event was created", lasting: true },
    draws: ["box", "line"],
    words: ["Couldn't confirm the event was created"],
  },
  "something that failed": {
    said: { line: "Couldn't pin the message. You're offline" },
    failed: true,
    draws: ["box", "symbol", "line"],
    words: ["Couldn't pin the message. You're offline"],
  },
  "a long failure that can be tried again": {
    said: {
      line: "Couldn't save the points for spring rush because the connection was lost. Your changes are still here",
      retry: () => {},
    },
    failed: true,
    draws: ["box", "symbol", "line"],
    words: [
      "Couldn't save the points for spring rush because the connection was lost. Your changes are still here",
      "Try again",
    ],
  },
};
