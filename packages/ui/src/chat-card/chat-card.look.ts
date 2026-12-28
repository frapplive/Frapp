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
    ink: ["words", "done", "quiet", "faint", "good", "bad", "warn"],
  },
  parts: {
    /** Where a posted ticket or task stands, as wide as a card. */
    stand: { base: { marginTop: 1.5, width: "full", maxWidth: "dialog" } },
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
    title: {
      base: { text: "body", textWeight: "semibold", color: "text" },
      when: {
        // A record this reader can't open, or one still being read.
        ink: { quiet: { color: "textMuted" }, faint: { color: "textFaint" } },
      },
    },
    /** What someone did, in one line: who, how much and when stand out. */
    sentence: {
      base: {
        marginTop: 0.5,
        text: "body",
        textWeight: "semibold",
        color: "text",
      },
    },
    /** Some of its words, quieter or in an ink of their own. */
    said: {
      base: { text: "body", textWeight: "semibold" },
      when: {
        ink: {
          quiet: { textWeight: "regular", color: "textMuted" },
          good: { color: "ok" },
          bad: { color: "bad" },
        },
      },
    },
    /** How it stands now, after what it is. */
    state: {
      base: { text: "small", textWeight: "semibold" },
      when: {
        ink: {
          good: { color: "ok" },
          bad: { color: "bad" },
          warn: { color: "warn" },
        },
      },
    },
    /** A member's own words, behind a rule so they read as quoted. */
    quote: {
      base: {
        marginTop: 1.5,
        paddingLeft: 2.5,
        borderLeftWidth: "pen",
        borderColor: "lineStrong",
      },
    },
    quoted: { base: { text: "meta", color: "textMuted" } },
    /** Side by side: a line and what it opens, or a tick and its words. */
    beside: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 3,
        rowGap: 1,
      },
      when: {
        over: {
          near: { marginTop: 1 },
          clear: { marginTop: 1.5, columnGap: 1.5 },
        },
      },
    },
    /** What the card asks to be answered with. */
    buttons: {
      base: { flexDirection: "row", flexWrap: "wrap", gap: 2, marginTop: 2.5 },
    },
    /** Something shared: its symbol, its words and what opens it. */
    thing: {
      base: { flexDirection: "row", alignItems: "flex-start", gap: 2.5 },
    },
    mark: { base: { marginTop: 0.5 } },
    words: { base: { flex: 1 } },
    /** A card of rows: its heading, then parts each under a hairline. */
    head: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        paddingVertical: 3,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
    },
    part: {
      base: { borderTopWidth: "hair", borderColor: "line" },
      when: {
        holds: {
          words: {
            paddingVertical: 2.5,
            paddingLeft: "controlInset",
            paddingRight: "controlInset",
          },
        },
      },
    },
    /** A line of facts or a state. */
    line: {
      base: { text: "meta", color: "textMuted" },
      when: {
        over: {
          near: { marginTop: 1 },
          clear: { marginTop: 1.5 },
          far: { marginTop: 2 },
        },
        place: {
          // What is beside it goes under it once this little is left.
          fills: { flex: 1, minWidth: "rowPicker" },
          gives: { flexShrink: 1 },
        },
        ink: {
          words: { color: "text" },
          done: { color: "text", textWeight: "semibold" },
        },
      },
    },
  },
});
export type ChatCardLook = typeof chatCardLook;
