import { look } from "../look/look";

/**
 * Who someone is, on a sheet of paper: their face beside their name, what they
 * study or go by, how they are right now, what they say about themselves, and
 * the roles they hold. Your own Profile and everyone else's lead with it.
 */
export const nameCardLook = look({
  name: "name-card",
  variants: {
    tone: ["ok", "warn", "bad", "faint"],
    beside: ["menu", "nothing"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        gap: 3,
        paddingVertical: 4,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "pane",
        paper: "sheet",
        shadow: "paper",
      },
    },
    head: { base: { flexDirection: "row", alignItems: "center", gap: 3.5 } },
    who: {
      base: { flex: 1, alignItems: "flex-start" },
      when: { beside: { menu: { paddingRight: 8 }, nothing: {} } },
    },
    // In the card's own corner, level with the name however tall the head is.
    menu: { base: { position: "absolute", top: 1, right: 1 } },
    name: {
      base: { text: "displaySmall", textWeight: "bold", color: "paper.ink" },
    },
    line: { base: { text: "body", color: "paper.inkMuted" } },
    status: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        marginTop: 1,
      },
    },
    tone: {
      base: { width: "dot", height: "dot", borderRadius: "full" },
      when: {
        tone: {
          ok: { backgroundColor: "dot.green" },
          warn: { backgroundColor: "dot.amber" },
          bad: { backgroundColor: "paper.ring" },
          faint: { backgroundColor: "paper.underFar" },
        },
      },
    },
    // It gives way to its own length, never the dot before it.
    statusWord: {
      base: { text: "body", textWeight: "semibold", color: "paper.ink" },
    },
    bio: { base: { text: "bodyLarge", color: "paper.ink" } },
    roles: { base: { flexDirection: "row", flexWrap: "wrap", gap: 1.5 } },
    role: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        minHeight: 7,
        paddingLeft: 2.5,
        paddingRight: 3,
        borderRadius: "full",
        backgroundColor: "paper.label",
      },
    },
    // A role's color is the chapter's own, so the drawing paints it.
    roleDot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "paper.underFar",
      },
    },
    roleWord: {
      base: { text: "label", textWeight: "semibold", color: "paper.ink" },
    },
  },
});
export type NameCardLook = typeof nameCardLook;
