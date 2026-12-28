import { look } from "../look/look";

/**
 * What the next send answers, changes or passes on, at the top of the message
 * box. On web's box it wears the fill of a sent reply's quote. The phone's is
 * glass, where quiet words on a see-through fill measure under 4.5:1 over a
 * photo, so there it is solid, with the corner of what it stands in.
 */
export const composerQuoteLook = look({
  name: "composer-quote",
  variants: { on: ["box", "glass"] },
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        // To its words: where the field's own start.
        paddingLeft: 3.5,
      },
      when: {
        on: {
          box: { borderRadius: "group", backgroundColor: "replyFill" },
          glass: { borderRadius: "pane", backgroundColor: "raised" },
        },
      },
    },
    says: { base: { flex: 1, paddingVertical: 1 } },
    // As far apart as a sent reply's face, name and words.
    top: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    lead: { base: { text: "meta", color: "textMuted" } },
    name: {
      base: {
        flexShrink: 1,
        text: "meta",
        textWeight: "semibold",
        color: "text",
      },
    },
    line: { base: { text: "meta", color: "textMuted" } },
    note: { base: { marginTop: 1, text: "meta", color: "text" } },
  },
});
export type ComposerQuoteLook = typeof composerQuoteLook;
