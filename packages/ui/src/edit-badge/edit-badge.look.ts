import { look } from "../look/look";

/**
 * The pencil on the corner of a picture a press changes. Each drawing says how
 * far over the corner it hangs, which is no step a look has.
 */
export const editBadgeLook = look({
  name: "edit-badge",
  variants: { as: ["accent", "paper"] },
  parts: {
    frame: {
      base: {
        position: "absolute",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
      },
      when: {
        as: {
          accent: {
            width: "mark",
            height: "mark",
            backgroundColor: "accent.primary",
            color: "accent.onPrimary",
          },
          paper: {
            width: "icon",
            height: "icon",
            backgroundColor: "paper.print",
            color: "paper.ink",
          },
        },
      },
    },
  },
});
export type EditBadgeLook = typeof editBadgeLook;
