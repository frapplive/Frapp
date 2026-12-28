import { look } from "../look/look";

/** The words of a message, and what can stand in them. */
export const messageWordsLook = look({
  name: "message-words",
  variants: {
    /** In a list of messages, as a row's own words are. */
    size: ["row"],
    ink: ["quiet", "important"],
    state: ["sending"],
    /** On what can't be read through: a photo behind the chat, your bubble. */
    fill: ["solid"],
    on: ["own"],
    side: ["own"],
    hover: ["line"],
  },
  parts: {
    words: {
      base: { text: "body", color: "text" },
      when: {
        size: { row: { text: "label" } },
        ink: { quiet: { color: "textMuted" } },
        state: { sending: { opacity: "inFlight" } },
        on: { own: { color: "accent.onPrimary" } },
      },
    },
    heading: { base: { text: "heading" } },
    title: { base: { text: "title" } },
    /** The smallest title: the words' own size. */
    strong: { run: true, base: { textWeight: "semibold" } },
    link: {
      run: true,
      base: { textDecorationLine: "underline", color: "accent.text" },
      when: { on: { own: { color: "accent.onPrimary" } } },
    },
    mention: {
      run: true,
      base: { textWeight: "semibold", color: "accent.text" },
      when: {
        on: { own: { backgroundColor: "raised" } },
        hover: { line: { textDecorationLine: "underline" } },
      },
    },
    code: {
      run: true,
      base: { backgroundColor: "fillActive" },
      when: {
        fill: { solid: { backgroundColor: "raised" } },
        on: { own: { color: "text" } },
      },
    },
    /** What marks the message, after its last word or under what it drew. */
    mark: {
      run: true,
      base: { text: "small", color: "textMuted" },
      when: {
        ink: { important: { textWeight: "semibold", color: "bad" } },
        on: { own: { color: "accent.onPrimary" } },
      },
    },
    marks: {
      // Beside a name, a long flag wraps rather than run out of a narrow pane.
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        flexShrink: 1,
        columnGap: 1.5,
      },
      when: { side: { own: { alignSelf: "flex-end" } } },
    },
  },
});
export type MessageWordsLook = typeof messageWordsLook;
