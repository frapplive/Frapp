import { look } from "../look/look";

/** A name over what is under it, in a list of days or beside one. */
export const daySectionLook = look({
  name: "day-section",
  variants: {},
  parts: {
    section: { base: { gap: 2.5 } },
    // The date goes under a name it doesn't fit beside.
    heading: { base: { flexDirection: "row", flexWrap: "wrap", gap: 2 } },
    name: { base: { text: "title", textWeight: "bold", color: "text" } },
    after: { base: { text: "label", color: "textMuted" } },
  },
});
export type DaySectionLook = typeof daySectionLook;
