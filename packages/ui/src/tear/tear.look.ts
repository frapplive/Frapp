import { inEachColour, TICKET_COLOURS } from "../look/colours";
import { look } from "../look/look";

/** The strip between a ticket's stub and the rest of it. */
export const tearLook = look({
  name: "tear",
  variants: {
    color: TICKET_COLOURS,
    worn: TICKET_COLOURS,
    cut: [...TICKET_COLOURS, "sheet"],
    size: ["next", "small"],
  },
  parts: {
    frame: {
      base: { width: "ticketTear" },
      when: {
        size: {
          next: { width: "ticketTearNext" },
          small: { width: "ticketTearSmall" },
        },
      },
    },
    bite: {
      base: { width: "full", height: 2 },
      when: { size: { next: { height: 2.5 }, small: { height: 1.5 } } },
    },
    // The line is laid over its box: a browser gives a drawing a height of its
    // own, which would stretch the ticket.
    seam: { base: { flex: 1 } },
    line: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
    },
    stub: {
      base: { fill: "ticketStub.plain" },
      when: {
        color: inEachColour("fill", "ticketStub"),
        worn: inEachColour("fill", "ticket"),
      },
    },
    body: {
      base: { fill: "ticket.plain" },
      when: {
        cut: {
          ...inEachColour("fill", "ticket"),
          sheet: { fill: "paper.sheet" },
        },
      },
    },
    holes: { base: { stroke: "paper.inkMuted", opacity: "disabled" } },
  },
});
export type TearLook = typeof tearLook;
