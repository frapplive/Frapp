import type { ComponentType } from "react";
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
