import { look } from "../look/look";

/** Who will see photos from a locked channel, before they are added. */
export const audienceLineLook = look({
  name: "audience-line",
  variants: { is: ["unsaid"] },
  parts: {
    line: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        flexShrink: 1,
        color: "textMuted",
      },
      when: { is: { unsaid: { opacity: "hidden" } } },
    },
    words: { base: { flexShrink: 1, text: "label", color: "textMuted" } },
  },
});
export type AudienceLineLook = typeof audienceLineLook;
