import { look } from "../look/look";

/**
 * Where a day starts between two messages, and where what the reader hasn't
 * read starts, each a word between two rules; and the day floating over the
 * messages while they move.
 */
export const dayLineLook = look({
  name: "day-line",
  variants: { says: ["new"] },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3.5,
        marginTop: 2.5,
        paddingBottom: 1.5,
      },
    },
    rule: {
      base: { flex: 1, borderTopWidth: "hair", borderColor: "line" },
      when: { says: { new: { borderColor: "lineStrong" } } },
    },
    words: {
      base: { text: "small", textWeight: "semibold", color: "textMuted" },
      when: { says: { new: { color: "text" } } },
    },
    float: {
      base: {
        paddingVertical: 1,
        paddingLeft: 3,
        paddingRight: 3,
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "float",
        shadow: "bar",
      },
    },
  },
});
export type DayLineLook = typeof dayLineLook;
