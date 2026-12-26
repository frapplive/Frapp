import { look } from "../look/look";

/** Something a meeting decided: how it went, then what, and its vote. */
export const decisionLook = look({
  name: "decision",
  variants: { outcome: ["passed"] },
  parts: {
    frame: {
      base: { width: "full", flexDirection: "row", gap: 3 },
    },
    disc: {
      base: {
        width: 7,
        height: 7,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        backgroundColor: "fillControl",
      },
      when: { outcome: { passed: { backgroundColor: "okWash" } } },
    },
    body: { base: { flex: 1, paddingTop: 0.5 } },
    title: { base: { text: "title", textWeight: "semibold", color: "text" } },
    text: { base: { text: "bodyLarge", color: "textMuted", marginTop: 0.5 } },
    vote: {
      base: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 2.5,
        marginTop: 1,
      },
    },
    track: {
      base: {
        width: "cityColumn",
        height: 1.5,
        borderRadius: "full",
        overflow: "hidden",
        backgroundColor: "plainHeld",
      },
    },
    // How much of it was for is the caller's figure, so the drawing sets it.
    fill: {
      base: {
        height: "full",
        borderRadius: "full",
        backgroundColor: "textMuted",
      },
      when: { outcome: { passed: { backgroundColor: "ok" } } },
    },
    count: { base: { text: "label", color: "textMuted" } },
    set: {
      base: { flexDirection: "row", flexWrap: "wrap", gap: 2, marginTop: 2 },
    },
  },
});
export type DecisionLook = typeof decisionLook;
