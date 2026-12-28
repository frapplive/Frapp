import { look } from "../look/look";

/** A link in a message, unfurled: its site, its page's title and picture. */
export const linkCardLook = look({
  name: "link-card",
  variants: { hover: ["title"], press: ["down"] },
  parts: {
    /** No wider than the pane beside a conversation. */
    frame: {
      base: {
        alignSelf: "stretch",
        gap: 0.5,
        maxWidth: "sidePane",
        minHeight: "touch",
        marginTop: 1.5,
        paddingTop: 2,
        paddingBottom: 2,
        paddingLeft: 3,
        paddingRight: 3,
        borderLeftWidth: "pen",
        borderColor: "lineStrong",
        borderRadius: "control",
        backgroundColor: "float",
      },
      when: { press: { down: { opacity: "pressed" } } },
    },
    /** What opens the link, where the card also holds a video. */
    words: {
      base: { gap: 0.5 },
      when: { press: { down: { opacity: "pressed" } } },
    },
    site: { base: { text: "small", color: "textMuted" } },
    title: {
      base: { text: "meta", textWeight: "semibold", color: "text" },
      when: { hover: { title: { textDecorationLine: "underline" } } },
    },
    about: { base: { text: "small", color: "textMuted" } },
    picture: {
      base: {
        overflow: "hidden",
        marginTop: 1.5,
        borderRadius: "tile",
        backgroundColor: "fillHover",
      },
    },
  },
});
export type LinkCardLook = typeof linkCardLook;
