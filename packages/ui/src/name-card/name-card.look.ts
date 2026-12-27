import { PERSON_COLOURS } from "@repo/theme/paper";
import { cutInEachPerson } from "../look/colours";
import { look } from "../look/look";

/**
 * Who someone is, on a card in their own color: their face beside their name, what they
 * study or go by, how they are right now, what they say about themselves, and
 * the roles they hold. Your own Profile and everyone else's lead with it.
 */
export const nameCardLook = look({
  name: "name-card",
  variants: {
    color: PERSON_COLOURS,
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
        shadow: "paper",
      },
      when: { color: cutInEachPerson },
    },
    head: { base: { flexDirection: "row", alignItems: "center", gap: 3.5 } },
    who: {
      base: { flex: 1, alignItems: "flex-start" },
      when: { beside: { menu: { paddingRight: 8 }, nothing: {} } },
    },
    // In the card's own corner, level with the name however tall the head is.
    menu: { base: { position: "absolute", top: 1, right: 1 } },
    name: {
      base: {
        text: "displaySmall",
        textWeight: "bold",
        color: "paper.inkLight",
      },
    },
    line: { base: { text: "body", color: "paper.inkLight" } },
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
          faint: { backgroundColor: "paper.inkLightMuted" },
        },
      },
    },
    // It gives way to its own length, never the dot before it.
    statusWord: {
      base: { text: "body", textWeight: "semibold", color: "paper.inkLight" },
    },
    bio: { base: { text: "bodyLarge", color: "paper.inkLight" } },
    roles: { base: { flexDirection: "row", flexWrap: "wrap", gap: 1.5 } },
  },
});
export type NameCardLook = typeof nameCardLook;
