import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket as cuts } from "@repo/theme/paper";
import type { ComponentType } from "react";
import { StyleSheet } from "react-native";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { ticketLook } from "./ticket.look";
import { ticketPicks, type TicketProps } from "./ticket.model";
import { Ticket as PhoneTicket } from "./ticket.phone";
import { ticketStates } from "./ticket.states";
import { Ticket as WebTicket } from "./ticket.web";

const kebab = (part: string) =>
  part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const PART = new Map(
  Object.keys(ticketLook.parts).map((part) => [kebab(part), part]),
);

function draw(Ticket: ComponentType<TicketProps>, props: TicketProps) {
  let drawn: ReactTestRenderer;
  act(() => {
    drawn = create(<Ticket {...props} />);
  });
  return drawn!.root;
}

/** Every line of words a drawing puts on the screen, in order. */
const words = (root: ReactTestInstance) =>
  root
    .findAll(({ type }) => typeof type === "string")
    .flatMap(({ children }) =>
      children.filter((child) => typeof child === "string"),
    );

describe.each(Object.entries(ticketStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    const parts = draw(WebTicket, props)
      .findAll(({ type }) => typeof type === "string")
      .map(
        ({ props: { className } }) =>
          /^ui-ticket-([a-z-]+?)(?: |$)/.exec(className ?? "")?.[1],
      )
      .filter((name) => name !== undefined);
    expect(parts.map((name) => PART.get(name))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    const seen = new Set<ReactTestInstance>();
    const parts = draw(PhoneTicket, props)
      .findAll(({ props: { testID } }) => /^ticket\./.test(testID ?? ""))
      // A component hands its test id on to what it draws: count it once.
      .filter((at) => {
        const inner =
          at.parent &&
          seen.has(at.parent) &&
          at.parent.props.testID === at.props.testID;
        seen.add(at);
        return !inner;
      })
      .map((at) => (at.props.testID as string).slice("ticket.".length));
    expect(parts).toEqual(draws);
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
    const body = props.next
      ? [paper.sheet, paper.sheetEnd]
      : [cut.near, cut.far];
    const stub = [props.over ? cut.near : cut.stub];
    expect(at("body")[0]!.backgroundColor).toBe(body[0]);
    expect(at("stub")[0]!.backgroundColor).toBe(stub[0]);
    const on = {
      ...{ hour: stub, under: stub },
      ...{ title: body, place: body, until: body, stampWord: body },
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
    StyleSheet.flatten(
      draw(PhoneTicket, { ...LATER, ...props }).findAll(
        ({ props: { testID } }) => testID === `ticket.${part}`,
      )[0]!.props.style,
    );
  const stamp = { word: "Required", ink: "bad" } as const;

  it("has a bright stub and a dark body in its color", () => {
    expect(seen({}, "stub").backgroundColor).toBe(cuts.amber.stub);
    expect(seen({}, "body").backgroundColor).toBe(cuts.amber.near);
    expect(seen({}, "hour").color).toBe(paper.ink);
  });

  it("is white and bigger when it is the one coming up", () => {
    expect(seen({ next: true }, "body").backgroundColor).toBe(paper.sheet);
    expect(seen({ next: true }, "title").color).toBe(paper.ink);
    expect(seen({ next: true }, "frame").minHeight).toBeGreaterThan(
      seen({}, "frame").minHeight as number,
    );
  });

  it("is dark all through once it is over, its picture faded", () => {
    expect(seen({ over: true }, "stub").backgroundColor).toBe(cuts.amber.near);
    expect(seen({ over: true }, "hour").color).toBe(paper.inkLight);
    expect(seen({ over: true }, "picture").opacity).toBeLessThan(1);
  });

  it("stamps in an ink that shows on the paper it is on", () => {
    expect(seen({ stamp }, "stampWord").color).toBe(paper.stampRustLight);
    expect(seen({ stamp, next: true }, "stampWord").color).toBe(
      paper.stampRust,
    );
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
