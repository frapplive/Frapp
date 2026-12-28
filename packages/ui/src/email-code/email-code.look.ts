import { look } from "../look/look";

/** An email address, then the code sent to it, inside a dialog or a sheet. */
export const emailCodeLook = look({
  name: "email-code",
  variants: { step: ["address", "code"] },
  parts: {
    frame: {
      base: { gap: 3 },
      when: { step: { code: { alignItems: "center" } } },
    },
    /** What the step is about, where nothing over it says so. */
    says: {
      base: { text: "label", color: "textMuted" },
      when: { step: { code: { text: "meta", textAlign: "center" } } },
    },
    boxes: { base: { alignSelf: "stretch" } },
    wrong: { base: { text: "meta", color: "bad", textAlign: "center" } },
    wait: {
      base: { text: "meta", color: "textMuted" },
      when: { step: { code: { textAlign: "center" } } },
    },
  },
});
export type EmailCodeLook = typeof emailCodeLook;
