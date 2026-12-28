import type { SendButtonProps } from "./send-button.model";

/** Every state Send can be in, and the parts both drawings show in it. */
export const sendButtonStates: Record<
  string,
  { props: SendButtonProps; draws: string[] }
> = {
  "ready to send": { props: { label: "Send" }, draws: ["frame"] },
  "nothing to send yet": {
    props: { label: "Send", ready: false, why: "Write something first" },
    draws: ["frame"],
  },
  "saving an edit": {
    props: { label: "Save", glyph: "save" },
    draws: ["frame"],
  },
  "stopping an answer": {
    props: { label: "Stop", glyph: "stop" },
    draws: ["frame", "stop"],
  },
};
