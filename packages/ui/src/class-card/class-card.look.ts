import { cutInEachColour, inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/** A class: its code on a band in its own color, and its name under it. */
export const classCardLook = look({
  name: "class-card",
  variants: { color: TICKET_COLOURS, size: ["open"] },
  parts: {
    // As tall as the tallest beside it.
    frame: { base: { width: "full", minHeight: "classCard", flexGrow: 1 } },
    band: {
      base: {
        paddingVertical: 2,
        paddingLeft: 3,
        paddingRight: 3,
        borderTopLeftRadius: "group",
        borderTopRightRadius: "group",
      },
      when: {
        color: inEachColour("backgroundColor", "ticketStub"),
        size: { open: { paddingLeft: 4, paddingRight: 4 } },
      },
    },
    code: { base: { text: "title", textWeight: "bold", color: "paper.ink" } },
    body: {
      base: {
        flexGrow: 1,
        gap: 1,
        paddingTop: 2,
        paddingBottom: 2.5,
        paddingLeft: 3,
        paddingRight: 3,
        borderBottomLeftRadius: "group",
        borderBottomRightRadius: "group",
      },
      when: {
        color: cutInEachColour,
        size: {
          open: {
            paddingTop: 3,
            paddingBottom: 4,
            paddingLeft: 4,
            paddingRight: 4,
          },
        },
      },
    },
    // It takes the room there is, so every card's last line is level.
    name: {
      base: {
        flexGrow: 1,
        text: "body",
        textWeight: "semibold",
        color: "paper.inkLight",
      },
      when: { size: { open: { text: "displaySmall", textWeight: "bold" } } },
    },
    line: {
      base: { text: "label", color: "paper.inkLight" },
      when: { size: { open: { text: "body" } } },
    },
  },
});
export type ClassCardLook = typeof classCardLook;
