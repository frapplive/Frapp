import { look } from "../look/look";

/**
 * A note over the message box: one line or more, each with what it says and
 * its one press, and one X for all of them.
 */
export const noteBarLook = look({
  name: "note-bar",
  // The phone's stands in the bar with the message box, web's on the page.
  variants: { on: ["page"], line: ["next"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        paddingRight: 1.5,
      },
      when: {
        on: { page: { borderRadius: "group", backgroundColor: "raised" } },
      },
    },
    lines: { base: { flex: 1 } },
    line: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        minHeight: "touch",
        color: "textMuted",
      },
      when: {
        line: { next: { borderTopWidth: "hair", borderColor: "line" } },
      },
    },
    says: { base: { flex: 1, text: "meta", color: "textMuted" } },
  },
});
export type NoteBarLook = typeof noteBarLook;
