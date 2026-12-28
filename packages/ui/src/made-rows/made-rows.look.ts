import { look } from "../look/look";

/** What a new chapter or council gets, each one ticked when it has it. */
export const madeRowsLook = look({
  name: "made-rows",
  variants: {
    /** Beside the house, where the words start at one side. */
    at: ["beside"],
    is: ["done", "missed"],
  },
  parts: {
    rows: {
      base: { alignSelf: "center", gap: 2.5, paddingBottom: 2 },
      when: { at: { beside: { alignSelf: "flex-start" } } },
    },
    row: { base: { flexDirection: "row", alignItems: "center", gap: 2.5 } },
    // A long name takes a second line rather than the row's end.
    words: {
      base: { flexShrink: 1, text: "body", color: "textFaint" },
      when: { is: { done: { color: "text" } } },
    },
    mark: {
      base: {
        width: "icon",
        height: "icon",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
      },
      when: {
        is: {
          done: { backgroundColor: "houseGold" },
          missed: { borderWidth: "pen", borderColor: "textOff" },
        },
      },
    },
  },
});
export type MadeRowsLook = typeof madeRowsLook;
