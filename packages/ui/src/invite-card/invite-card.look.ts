import { look } from "../look/look";

/** The invite link as a chat shows it: the chapter's house, and who asks. */
export const inviteCardLook = look({
  name: "invite-card",
  variants: {},
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        overflow: "hidden",
        borderRadius: "pane",
        borderWidth: "line",
        borderColor: "line",
        backgroundColor: "raised",
      },
    },
    picture: { base: { width: "linkPicture", minHeight: "linkPicture" } },
    words: {
      base: {
        flex: 1,
        justifyContent: "center",
        gap: 0.5,
        paddingVertical: 2.5,
        paddingLeft: 3.5,
        paddingRight: 3.5,
      },
    },
    invited: {
      base: { text: "label", textWeight: "semibold", color: "text" },
    },
    site: { base: { text: "small", color: "textFaint" } },
  },
});
export type InviteCardLook = typeof inviteCardLook;
