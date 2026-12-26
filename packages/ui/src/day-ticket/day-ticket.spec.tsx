import { createElement, type ReactNode } from "react";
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
import {
  DayTicket as PhoneDayTicket,
  OpenedDay as PhoneOpenedDay,
} from "./day-ticket.phone";
import { dayTicketStates, openedDayStates } from "./day-ticket.states";
import {
  DayTicket as WebDayTicket,
  OpenedDay as WebOpenedDay,
} from "./day-ticket.web";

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

describe.each(Object.entries(openedDayStates))(
  "opened: %s",
  (_, { props, draws }) => {
    it("draws its parts and says the same on both", () => {
      const web = draw(WebOpenedDay, props);
      const phone = draw(PhoneOpenedDay, props);
      expect(partsOnWeb(dayTicketLook, web)).toEqual(draws);
      expect(partsOnPhone(dayTicketLook, phone)).toEqual(draws);
      expect(words(phone).sort()).toEqual(words(web).sort());
    });
  },
);

describe("an opened one", () => {
  const { props } = openedDayStates["a meeting that is over"]!;
  const at = (
    of: Partial<typeof props>,
    part: keyof typeof dayTicketLook.parts,
  ) =>
    styleOnPhone(
      dayTicketLook,
      draw(PhoneOpenedDay, { ...props, ...of }),
      part,
    );

  it.each(TICKET_COLOURS)("can be read in %s", (color) => {
    const full = { color, about: "Spring budget." };
    expect(at(full, "side").backgroundColor).toBe(ticket[color].stub);
    for (const part of [
      ...(["name", "when", "place", "countWords", "about"] as const),
    ])
      expect(
        contrastRatio(
          parseHex(at(full, part).color as string)!,
          parseHex(ticket[color].near)!,
        ),
        part,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("holds the room its count takes, so nothing under it moves", () => {
    expect(at({ count: "coming" }, "count").minHeight).toBeGreaterThanOrEqual(
      at({}, "countWords").lineHeight as number,
    );
  });

  it("puts a caller's presses around when it was and who came", () => {
    const nav = (it: ReactNode) => createElement("nav", {}, it);
    const pressed = { ...props, around: { when: nav, count: nav } };
    for (const drawn of [
      draw(PhoneOpenedDay, pressed),
      draw(WebOpenedDay, pressed),
    ])
      expect(drawn.findAllByType("nav" as never).map(words)).toEqual([
        [props.when],
        [props.faces, props.count],
      ]);
  });
});
