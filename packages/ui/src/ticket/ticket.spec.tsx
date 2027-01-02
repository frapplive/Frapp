import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket as cuts } from "@repo/theme/paper";
import { container } from "@repo/theme/tokens";
import { Dimensions, StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { ticketLook } from "./ticket.look";
import { ticketPicks, type TicketProps } from "./ticket.model";
import { Ticket as PhoneTicket } from "./ticket.phone";
import { ticketStates } from "./ticket.states";
import { Ticket as WebTicket } from "./ticket.web";

/** A phone's window that wide, which a test runner has none of. */
const windowOf = (width: number) =>
  Dimensions.set({ window: { width, height: 852, scale: 3, fontScale: 1 } });
windowOf(393);

describe.each(Object.entries(ticketStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(ticketLook, draw(WebTicket, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(ticketLook, draw(PhoneTicket, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneTicket, props))).toEqual(
      words(draw(WebTicket, props)),
    );
  });
});

describe.each(Object.entries(ticketStates))("%s, read", (_, { props }) => {
  it("has 4.5 to 1 on whatever paper each of its words is on", () => {
    const drawn = draw(PhoneTicket, props);
    const at = (part: string) =>
      drawn
        .findAll(({ props: { testID } }) => testID === `ticket.${part}`)
        .slice(0, 1)
        .map(({ props: { style } }) => StyleSheet.flatten(style));
    const cut = cuts[props.color];
    // Light falls across the body, so a word is read on either side of it.
    const body = [cut.near, cut.far];
    const stub = [props.over ? cut.near : cut.stub];
    expect(at("body")[0]!.backgroundColor).toBe(body[0]);
    expect(at("stub")[0]!.backgroundColor).toBe(stub[0]);
    const on = {
      ...{ hour: stub, under: stub },
      ...{ title: body, place: body, until: body },
    };
    for (const [part, sides] of Object.entries(on))
      for (const { color } of at(part))
        for (const side of sides)
          expect(
            contrastRatio(parseHex(color as string)!, parseHex(side)!),
            part,
          ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

describe("what a ticket looks like", () => {
  const LATER = ticketStates["an event later on"]!.props;
  /** How the phone draws a part, all its styles as one. */
  const seen = (props: Partial<TicketProps>, part: string) =>
    styleOnPhone(ticketLook, draw(PhoneTicket, { ...LATER, ...props }), part);

  it("has a bright stub and a dark body in its color", () => {
    expect(seen({}, "stub").backgroundColor).toBe(cuts.amber.stub);
    expect(seen({}, "body").backgroundColor).toBe(cuts.amber.near);
    expect(seen({}, "hour").color).toBe(paper.ink);
  });

  it("is bigger when it is the one coming up, and in its own color", () => {
    expect(seen({ next: true }, "body").backgroundColor).toBe(cuts.amber.near);
    expect(seen({ next: true }, "title").color).toBe(paper.inkLight);
    expect(seen({ next: true }, "frame").minHeight).toBeGreaterThan(
      seen({}, "frame").minHeight as number,
    );
  });

  it("is dark all through once it is over, its picture faded", () => {
    expect(seen({ over: true }, "stub").backgroundColor).toBe(cuts.amber.near);
    expect(seen({ over: true }, "hour").color).toBe(paper.inkLight);
    expect(seen({ over: true }, "picture").opacity).toBeLessThan(1);
  });

  it("leaves its picture out on a narrow phone, and gives the words its place", () => {
    const drawnAt = (width: number) => {
      windowOf(width);
      const root = draw(PhoneTicket, { ...LATER, next: true });
      return {
        parts: partsOnPhone(ticketLook, root),
        room: styleOnPhone(ticketLook, root, "place").paddingRight,
        stub: styleOnPhone(ticketLook, root, "stub").width,
      };
    };
    expect(drawnAt(393).parts).toContain("picture");
    expect(drawnAt(320).parts).not.toContain("picture");
    expect(drawnAt(320).room).toBe(0);
    expect(drawnAt(320).stub).toBeLessThan(drawnAt(393).stub as number);
    windowOf(393);
  });

  /** The classes of a part as the browser draws it. */
  const classesOn = (part: string, props: Partial<TicketProps> = {}) =>
    draw(WebTicket, { ...LATER, ...props }).findAll(
      ({ props: { className } }) =>
        `${className}`.split(" ").includes(`ui-ticket-${part}`),
    )[0]!.props.className as string;

  // jsdom wraps no words, so what is checked is the rule each part carries.
  it("takes a name or a place of one long word to another line", () => {
    for (const part of ["title", "place"])
      expect(classesOn(part, { place: "Riverfront" })).toContain(
        "fr:break-words",
      );
  });

  it("gives its words the stub's width where it is very thin", () => {
    for (const next of [true, false]) {
      expect(classesOn("stub", { next })).toContain(
        "fr:@max-ticket-thin/ticket:w-ticket-stub-small",
      );
      expect(classesOn("hour", { next })).toContain(
        "fr:@max-ticket-thin/ticket:text-title",
      );
    }
    expect(container.ticketThin).toBeLessThan(container.ticketNarrow);
  });

  it("grows for a long name, so its second line clears the picture", () => {
    const tall = (title: string) =>
      seen({ next: true, title }, "body").minHeight;
    expect(tall("Exec Board Sync")).toBeUndefined();
    const { height } = seen({ next: true }, "picture");
    const { lineHeight } = seen({ next: true }, "title");
    const { paddingVertical } = seen({ next: true }, "body");
    expect(
      (tall("Alumni and parents networking night") as number) -
        (height as number),
    ).toBeGreaterThanOrEqual(
      // The picture's own top edge is clear paper.
      (paddingVertical as number) + 2 * (lineHeight as number) - 4,
    );
  });
});

it("splits an hour from what goes under it, and leaves words whole", () => {
  const stub = (time: string) => {
    const { hour, under } = ticketPicks({
      ...ticketStates["an hour with no AM or PM"]!.props,
      time,
    });
    return [hour, under];
  };
  expect(stub("7:00 PM")).toEqual(["7:00", "PM"]);
  // The space a phone's own clock puts there is a narrow one.
  expect(stub("7:00\u202fPM")).toEqual(["7:00", "PM"]);
  expect(stub("19:00")).toEqual(["19:00", undefined]);
  expect(stub("All day")).toEqual([undefined, "All day"]);
});
