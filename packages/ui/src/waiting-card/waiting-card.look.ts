import { look } from "../look/look";

/**
 * A card waiting in the message box until Send, lifted off the box: the
 * raised surface with a brighter edge and a shadow. What it says is drawn as
 * the posted card draws it (`chat-card`).
 */
export const waitingCardLook = look({
  name: "waiting-card",
  variants: {
    holds: ["striped"],
    now: ["sending", "editing"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        maxWidth: "dialog",
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "cardWaitingEdge",
        backgroundColor: "held",
        shadow: "cardWaiting",
      },
      when: {
        now: {
          sending: { opacity: "inFlight" },
          // Its form is open beside the conversation.
          editing: { ring: "accent.border" },
        },
      },
    },
    top: { base: { flexDirection: "row", alignItems: "flex-start" } },
    says: {
      base: {
        flex: 1,
        flexDirection: "row",
        gap: 2.5,
        paddingVertical: 3,
        paddingLeft: 3.5,
      },
      // Room on the left for the stripe.
      when: { holds: { striped: { paddingLeft: 6 } } },
    },
    words: { base: { flex: 1 } },
    options: { base: { marginTop: 1.5, gap: 1 } },
    option: { base: { flexDirection: "row", alignItems: "center", gap: 2 } },
    optionWords: { base: { flexShrink: 1, text: "meta", color: "text" } },
    buttons: {
      base: {
        flexDirection: "row",
        gap: 1,
        paddingVertical: 1.5,
        paddingLeft: 1.5,
        paddingRight: 1.5,
      },
    },
    /** Who here won't see it whole, under a rule. */
    foot: { base: { paddingBottom: 3, paddingLeft: 3.5, paddingRight: 3.5 } },
    warn: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        paddingTop: 2.5,
        borderTopWidth: "hair",
        borderColor: "line",
      },
    },
    warnWords: { base: { flex: 1, text: "meta", color: "warn" } },
  },
});
export type WaitingCardLook = typeof waitingCardLook;
