import { look } from "../look/look";

/**
 * One line about the whole conversation, floating over the top of its
 * messages so nothing moves: an important one still unseen, a jump that is
 * looking, messages held back.
 */
export const messageNoticeLook = look({
  name: "message-notice",
  variants: {
    // A press brings its own room.
    holds: ["press"],
    // A round X stands near the corner.
    ends: ["round"],
    kind: ["important", "warning"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    frame: {
      base: {
        maxWidth: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingVertical: 1.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "float",
        shadow: "bar",
      },
      when: {
        holds: { press: { gap: 1, paddingLeft: 1 } },
        ends: { round: { paddingVertical: 1, paddingRight: 1 } },
      },
    },
    goes: {
      base: {
        flexShrink: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingVertical: 1,
        paddingLeft: 2.5,
        paddingRight: 2.5,
        borderRadius: "bar",
      },
      when: {
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    words: { base: { flexShrink: 1, text: "meta", color: "textMuted" } },
    title: {
      base: { text: "meta", textWeight: "semibold", color: "text" },
      when: { kind: { important: { color: "bad" } } },
    },
    /** The ink of the sign before it. */
    sign: {
      base: { color: "warn" },
      when: { kind: { important: { color: "bad" } } },
    },
  },
});
export type MessageNoticeLook = typeof messageNoticeLook;
