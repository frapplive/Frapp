import { look } from "../look/look";

/** What somebody wrote about a person, on the page itself. */
export const noteLook = look({
  name: "note",
  variants: { on: ["card"] },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
      },
    },
    main: { base: { flex: 1, gap: 0.5 } },
    head: {
      base: {
        width: "full",
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 2,
      },
    },
    name: { base: { text: "body", textWeight: "bold", color: "text" } },
    day: {
      base: { text: "label", color: "textMuted" },
      when: { on: { card: { color: "paper.inkLight" } } },
    },
    words: { base: { text: "answer", color: "text" } },
    menu: { base: { alignItems: "center", justifyContent: "center" } },
  },
});
export type NoteLook = typeof noteLook;
