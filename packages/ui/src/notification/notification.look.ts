import { look } from "../look/look";

/** One notification: a dot while it is unread, whose it is, and what it says. */
export const notificationLook = look({
  name: "notification",
  // The phone's is a row of a list, web's one in the panel under the bell.
  variants: {
    by: ["touch"],
    /** The phone's says it in the title too: white and bold until it is read. */
    read: ["no", "yes"],
    /** It has a title and nothing under it, beside the middle of the face. */
    says: ["title"],
    hover: ["fill"],
    press: ["fill"],
  },
  parts: {
    row: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
        paddingVertical: 2,
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "control",
      },
      when: {
        by: {
          touch: {
            minHeight: "rowLarge",
            alignItems: "center",
            gap: 2,
            paddingVertical: 1.5,
            paddingLeft: "controlInset",
            paddingRight: "controlInset",
          },
        },
        says: { title: { alignItems: "center" } },
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillHover" } },
      },
    },
    /** As tall as the face, so the dot stands beside its middle. */
    dot: {
      base: {
        width: "dot",
        height: "faceMedium",
        alignItems: "center",
        justifyContent: "center",
      },
    },
    words: {
      base: { flex: 1 },
      when: { by: { touch: { paddingLeft: 1, paddingRight: 1 } } },
    },
    title: {
      base: { text: "label", color: "text" },
      when: {
        by: { touch: { text: "bodyLarge" } },
        read: {
          no: { textWeight: "bold" },
          yes: { textWeight: "regular", color: "textMuted" },
        },
      },
    },
    /** Whoever it is from, where the title names them. */
    name: {
      run: true,
      base: { textWeight: "bold" },
      when: { read: { yes: { textWeight: "regular" } } },
    },
    body: { base: { text: "meta", color: "textMuted" } },
    /** Level with the title's first line; in the middle of a row on the phone. */
    time: {
      base: { text: "small", color: "textFaint", paddingTop: 0.5 },
      when: {
        by: { touch: { paddingTop: 0 } },
        says: { title: { paddingTop: 0 } },
      },
    },
  },
});
export type NotificationLook = typeof notificationLook;
