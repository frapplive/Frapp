import { look } from "../look/look";

/** The season's mark after a name, as tall as the name's own letters. */
export const flairLook = look({
  name: "flair",
  variants: {},
  parts: {
    hat: { base: { position: "absolute", width: "icon" } },
    mark: { base: { height: "iconSmall", alignSelf: "center" } },
  },
});
export type FlairLook = typeof flairLook;
