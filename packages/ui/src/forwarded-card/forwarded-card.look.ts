import { look } from "../look/look";

/** A message sent on from somewhere else, as it stands in the one it is in. */
export const forwardedCardLook = look({
  name: "forwarded-card",
  variants: {},
  parts: {
    frame: {
      base: {
        gap: 0.5,
        maxWidth: "paneNarrow",
        marginTop: 1,
        paddingVertical: 1.5,
        paddingLeft: 3,
        paddingRight: 3,
        borderLeftWidth: "pen",
        borderColor: "lineStrong",
        borderRadius: "control",
        backgroundColor: "float",
      },
    },
    type: {
      base: { text: "small", textWeight: "semibold", color: "textMuted" },
    },
    /** In place of what this reader can't see, or is gone. */
    instead: { base: { text: "small", color: "textMuted" } },
    byline: { base: { text: "small", color: "textMuted" } },
    author: { base: { text: "meta", textWeight: "semibold", color: "text" } },
    files: { base: { text: "small", color: "textMuted" } },
  },
});
export type ForwardedCardLook = typeof forwardedCardLook;
