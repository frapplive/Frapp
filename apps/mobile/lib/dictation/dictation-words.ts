import type { DictationNotice } from "./use-dictation";

/**
 * Dictation's words on the phone (#5276 Ask, #5772 today's chat, #7628 the
 * new tree's composer), once: today's controls
 * (`components/dictation/dictation-controls.tsx`) and the new tree's
 * (`frapp/chat/composer-dictation.tsx`) both say these. Phone only: web has
 * no mic.
 */
export const DICTATION_COPY = {
  dictate: "Dictate",
  cancel: "Cancel dictation",
  done: "Done",
  /** Stops listening and keeps the words in the field to fix (the new composer). */
  stop: "Stop dictation",
  listening: "Listening",
  tidying: "Tidying your words",
  original: "Original",
  originalHint: "Puts back exactly what you said",
  openSettings: "Open Settings",
  notice: {
    denied: "Frapp can't use the microphone or speech recognition.",
    "no-speech": "Didn't catch anything.",
    interrupted: "Dictation stopped.",
    unavailable: "Dictation isn't available right now.",
    failed: "Dictation stopped.",
    full: "That's all that fits in one question.",
    /** Chat's `full` when the message itself is full. */
    fullMessage: "That's all one message can hold.",
    /** Chat's `full` when one go reached what the cleanup takes. */
    fullDictation: "That's all one dictation can hold.",
  } satisfies Record<DictationNotice | "fullMessage" | "fullDictation", string>,
} as const;
