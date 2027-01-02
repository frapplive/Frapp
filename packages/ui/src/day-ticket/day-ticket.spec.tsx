import { createElement, type ReactNode } from "react";
import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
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
  PressedMeeting as PhonePressed,
} from "./day-ticket.phone";
import { dayTicketStates, openedDayStates } from "./day-ticket.states";
import {
  DayTicket as WebDayTicket,
  OpenedDay as WebOpenedDay,
  PressedMeeting as WebPressed,
} from "./day-ticket.web";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));
// Their menus open over the page, which there is none of here.
vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => children,
  MoreMenu: () => null,
}));
vi.mock("../menu/menu.phone", () => ({
  MoreMenu: () => null,
  useThingMenu: () => ({ has: false, isOpen: false, node: null }),
}));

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

  // jsdom lays nothing out, so what is checked is the rule the stub carries.
  it("gives its words the stub's width where it is very thin", () => {
    const classes = draw(WebOpenedDay, props)
      .findAll(({ type }) => typeof type === "string")
      .map(({ props: { className } }) => `${className}`.split(" "));
    const on = (part: string) =>
      classes.find((names) => names.includes(`ui-day-ticket-${part}`));
    expect(on("sheet")).toContain("fr:@container/day");
    expect(on("side")).toContain("fr:@max-ticket-thin/day:w-ticket-stub-small");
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

describe("a ticket under the pointer or a finger", () => {
  const ticketOf = {
    day: { month: "Dec", date: "6" },
    color: "amber",
    title: "Chapter meeting",
    track: "minutes: meeting",
    named: "Chapter meeting, December 6",
    label: "Chapter meeting, December 6, 12 points",
  } as const;

  it("opens, and is read in one line", () => {
    const onOpen = vi.fn();
    const link = draw(WebPressed, { ...ticketOf, href: "/events" });
    expect(link.findByType("a").props).toMatchObject({
      href: "/events",
      "aria-label": ticketOf.label,
    });
    const press = draw(PhonePressed, { ...ticketOf, onOpen }).findByType(
      Pressable,
    ).props;
    expect(press.accessibilityLabel).toBe(ticketOf.label);
    expect(press.accessibilityRole).toBe("button");
    press.onPress();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it.each([true, false])(
    "is a radio where one of a few is picked: %s",
    (on) => {
      const onPick = vi.fn();
      const pick = { value: "m1", picked: on, stop: true, onPick };
      const radio = draw(WebPressed, { ...ticketOf, pick }).findByType(
        "button",
      );
      expect(radio.props).toMatchObject({ role: "radio", "aria-checked": on });
      expect(radio.props.className.includes("--ring-picked")).toBe(on);
      const press = draw(PhonePressed, {
        ...ticketOf,
        picked: on,
        onOpen: onPick,
      }).findByType(Pressable).props;
      expect(press.accessibilityRole).toBe("radio");
      expect(press.accessibilityState.checked).toBe(on);
      radio.props.onClick();
      press.onPress();
      expect(onPick).toHaveBeenCalledTimes(2);
    },
  );

  it("is only read where it opens nothing", () => {
    expect(draw(WebPressed, ticketOf).findAllByType("button")).toHaveLength(0);
    const read = draw(PhonePressed, ticketOf).findByType(Pressable).props;
    expect(read.accessibilityRole).toBeUndefined();
    expect(read.disabled).toBe(true);
  });
});
