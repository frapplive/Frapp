import { look } from "../look/look";

export const formTitleLook = look({
  name: "form-title",
  variants: { size: ["display"] },
  parts: {
    title: {
      base: { text: "title", textWeight: "semibold", color: "text" },
      when: {
        size: { display: { text: "displaySmall", textWeight: "light" } },
      },
    },
  },
});
export type FormTitleLook = typeof formTitleLook;
