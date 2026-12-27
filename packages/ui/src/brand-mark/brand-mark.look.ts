import { look } from "../look/look";

/** As big as the symbols it stands among. */
export const brandMarkLook = look({
  name: "brand-mark",
  variants: { size: ["small"] },
  parts: {
    frame: {
      base: { width: "icon", height: "icon" },
      when: { size: { small: { width: "iconSmall", height: "iconSmall" } } },
    },
  },
});
export type BrandMarkLook = typeof brandMarkLook;
