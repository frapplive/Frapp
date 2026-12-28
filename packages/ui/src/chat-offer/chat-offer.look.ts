import { look } from "../look/look";

/** Something a card offers by name, with what takes it at the row's end. */
export const chatOfferLook = look({
  name: "chat-offer",
  variants: { after: ["another"] },
  parts: {
    all: { base: { marginTop: 2, gap: 2 } },
    row: {
      base: { flexDirection: "row", alignItems: "center", gap: 3 },
      when: {
        after: {
          another: {
            paddingTop: 2,
            borderTopWidth: "hair",
            borderColor: "line",
          },
        },
      },
    },
    words: { base: { flex: 1 } },
    name: { base: { text: "label", color: "text" } },
    note: { base: { text: "meta", color: "textMuted" } },
  },
});
export type ChatOfferLook = typeof chatOfferLook;
