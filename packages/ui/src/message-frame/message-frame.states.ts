import type { MessageFrameProps } from "./message-frame.model";

export const messageFrameStates: Record<string, MessageFrameProps> = {
  "a run's first": { density: "cozy", startsRun: true },
  "the next of its run": { density: "cozy" },
  "it mentions you": { density: "cozy", startsRun: true, pinged: true },
  "a jump landed on it": { density: "cozy", startsRun: true, lit: true },
  "its menu is open": { density: "cozy", startsRun: true, held: true },
  "Compact, a run's first": { density: "compact", startsRun: true },
  "Compact, the next of its run": { density: "compact" },
  "Compact, it mentions you": { density: "compact", pinged: true },
  "Bubbles, a run's first": { density: "bubbles", startsRun: true },
  "Bubbles, the next of its stack": { density: "bubbles" },
  "a change in the audit log": { density: "cozy", quiet: true },
  "Compact, a change in the audit log": { density: "compact", quiet: true },
};
