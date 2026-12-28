import { look } from "../look/look";

/**
 * The frame of a card someone posted in a conversation (R6Cards): a raised
 * surface with a hairline edge, no wider than a dialog, under the sender's
 * name. A card in chat is the board's own design, not a list row, so "Rows,
 * not cards" doesn't apply to it.
 */
export const chatCardLook = look({
  name: "chat-card",
  variants: {
    holds: ["words", "striped", "rows"],
    stripe: [
      "plain",
      "amber",
      "coral",
      "sky",
      "pink",
      "sand",
      "lime",
      "teal",
      "green",
    ],
    // How far a line stands under what is over it.
    over: ["near", "clear", "far"],
    place: ["fills", "gives"],
    ink: ["words", "done"],
  },
  parts: {
    frame: {
      base: {
        marginTop: 1.5,
        width: "full",
        maxWidth: "dialog",
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "raised",
      },
      when: {
        holds: {
          words: { paddingVertical: 3, paddingLeft: 3.5, paddingRight: 3.5 },
          // Room on the left for the stripe.
          striped: { paddingVertical: 3, paddingLeft: 6, paddingRight: 3.5 },
          // Rows run edge to edge, clipped to the corners as a `Group`'s are.
          rows: { overflow: "hidden" },
        },
      },
    },
    stripe: {
      base: {
        position: "absolute",
        top: 3,
        bottom: 3,
        left: 2,
        width: 1,
        borderRadius: "bar",
      },
      when: {
        stripe: {
          plain: { backgroundColor: "lineStrong" },
          amber: { backgroundColor: "event.amber" },
          coral: { backgroundColor: "event.coral" },
          sky: { backgroundColor: "event.sky" },
          pink: { backgroundColor: "event.pink" },
          sand: { backgroundColor: "event.sand" },
          lime: { backgroundColor: "event.lime" },
          teal: { backgroundColor: "event.teal" },
          green: { backgroundColor: "event.green" },
        },
      },
    },
    /** What it is, over its title: "Poll", "Sign-up · Closed". */
    type: {
      base: { text: "small", textWeight: "semibold", color: "textMuted" },
    },
    title: { base: { text: "body", textWeight: "semibold", color: "text" } },
    /** A line of facts or a state. */
    line: {
      base: { text: "meta", color: "textMuted" },
      when: {
        over: {
          near: { marginTop: 1 },
          clear: { marginTop: 1.5 },
          far: { marginTop: 2 },
        },
        place: { fills: { flex: 1 }, gives: { flexShrink: 1 } },
        ink: {
          words: { color: "text" },
          done: { color: "text", textWeight: "semibold" },
        },
      },
    },
  },
});
export type ChatCardLook = typeof chatCardLook;
