import { look } from "../look/look";

/** The words a search is for, where they stand in what it found. */
export const litLook = look({
  name: "lit",
  variants: { room: ["own"] },
  parts: {
    mark: {
      run: true,
      base: {
        borderRadius: "mark",
        backgroundColor: "accent.subtleBg",
        color: "accent.text",
      },
      when: { room: { own: { paddingLeft: 0.5, paddingRight: 0.5 } } },
    },
  },
});
export type LitLook = typeof litLook;
