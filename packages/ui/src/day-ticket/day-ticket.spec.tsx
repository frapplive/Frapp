import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { TICKET_COLOURS } from "../look/colours";
import { dayTicketLook } from "./day-ticket.look";
import { DayTicket as PhoneDayTicket } from "./day-ticket.phone";
import { dayTicketStates } from "./day-ticket.states";
import { DayTicket as WebDayTicket } from "./day-ticket.web";

describe.each(Object.entries(dayTicketStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(dayTicketLook, draw(WebDayTicket, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(dayTicketLook, draw(PhoneDayTicket, props))).toEqual(
      draws,
    );
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneDayTicket, props))).toEqual(
      words(draw(WebDayTicket, props)),
    );
  });
});

describe("what a day's ticket looks like", () => {
  const FULL = dayTicketStates["a meeting, and what happened at it"]!.props;

  it.each(TICKET_COLOURS)("can be read in %s", (color) => {
    const drawn = draw(PhoneDayTicket, { ...FULL, color, line: "Tonight" });
    const at = (part: Parameters<typeof styleOnPhone>[2]) =>
      styleOnPhone(dayTicketLook, drawn, part);
    const { stub, near, far } = ticket[color];
    expect(at("stub").backgroundColor).toBe(stub);
    expect(at("body").backgroundColor).toBe(near);
    const on = {
      ...{ month: [stub], date: [stub] },
      ...{ title: [near, far], line: [near, far], said: [near, far] },
    };
    for (const [part, sides] of Object.entries(on))
      for (const side of sides)
        expect(
          contrastRatio(parseHex(at(part).color as string)!, parseHex(side)!),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("has its date by the title once there are lines to read", () => {
    const stub = (points?: string[]) =>
      styleOnPhone(
        dayTicketLook,
        draw(PhoneDayTicket, { ...FULL, points }),
        "stub",
      ).justifyContent;
    expect(stub(["One"])).toBe("flex-start");
    expect(stub()).toBe("center");
    expect(stub([])).toBe("center");
  });
});
