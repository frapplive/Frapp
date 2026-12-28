import { look } from "../look/look";

/** One change in What's new: the part of the app it is in, and what changed. */
export const releaseLineLook = look({
  name: "release-line",
  variants: { on: ["group"], ink: ["fresh"] },
  parts: {
    frame: {
      base: { gap: 0.5 },
      when: {
        on: {
          group: {
            paddingVertical: 3,
            paddingLeft: "controlInset",
            paddingRight: "controlInset",
          },
        },
      },
    },
    place: { base: { text: "small", color: "textMuted" } },
    says: {
      base: { text: "body", color: "text" },
      when: { ink: { fresh: { textWeight: "semibold" } } },
    },
  },
});
export type ReleaseLineLook = typeof releaseLineLook;
