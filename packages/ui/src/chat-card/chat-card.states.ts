import type { ChatCardProps } from "./chat-card.model";

/**
 * Every state the card can be in, and the parts either drawing must show in
 * it. Written out, not worked out from the model.
 */
export const chatCardStates: Record<
  string,
  { props: Omit<ChatCardProps, "children">; draws: readonly string[] }
> = {
  "a poll or a task": { props: {}, draws: ["frame"] },
  "an event in its type's colour": {
    props: { stripe: "coral" },
    draws: ["frame", "stripe"],
  },
  "an event whose type has no colour": {
    props: { stripe: "plain" },
    draws: ["frame", "stripe"],
  },
  "a list of rows": { props: { flush: true }, draws: ["frame"] },
};
