import type { ChatCardProps } from "./chat-card.model";

/**
 * Every state the card can be in: the parts either drawing must show in it,
 * and what each part is picked to be. Written out, not worked out from the
 * model.
 */
export const chatCardStates: Record<
  string,
  {
    props: Omit<ChatCardProps, "children">;
    draws: {
      frame: { holds: "words" | "striped" | "rows" };
      stripe?: { stripe: NonNullable<ChatCardProps["stripe"]> };
    };
  }
> = {
  "a poll or a task": { props: {}, draws: { frame: { holds: "words" } } },
  "an event in its type's colour": {
    props: { stripe: "coral" },
    draws: { frame: { holds: "striped" }, stripe: { stripe: "coral" } },
  },
  "an event whose type has no colour": {
    props: { stripe: "plain" },
    draws: { frame: { holds: "striped" }, stripe: { stripe: "plain" } },
  },
  "a list of rows": {
    props: { flush: true },
    draws: { frame: { holds: "rows" } },
  },
};
