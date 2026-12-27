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
import { kindMarkLook } from "./kind-mark.look";
import {
  KindBar as PhoneKindBar,
  KindDay as PhoneKindDay,
  KindTicket as PhoneKindTicket,
} from "./kind-mark.phone";
import { KIND_TICKET_DRAWS, kindMarkStates } from "./kind-mark.states";
import {
  KindBar as WebKindBar,
  KindDay as WebKindDay,
  KindTicket as WebKindTicket,
} from "./kind-mark.web";

describe.each(Object.entries(kindMarkStates))("%s", (_, props) => {
  it("draws a type's ticket on both", () => {
    const web = draw(WebKindTicket, props);
    const phone = draw(PhoneKindTicket, props);
    expect(partsOnWeb(kindMarkLook, web)).toEqual(KIND_TICKET_DRAWS);
    expect(partsOnPhone(kindMarkLook, phone)).toEqual(KIND_TICKET_DRAWS);
    // The name beside it says what it is.
    expect(words(web)).toEqual([]);
    expect(words(phone)).toEqual([]);
  });

  it("draws a stage's bar on both", () => {
    expect(partsOnWeb(kindMarkLook, draw(WebKindBar, props))).toEqual(["bar"]);
    expect(partsOnPhone(kindMarkLook, draw(PhoneKindBar, props))).toEqual([
      "bar",
    ]);
  });

  it("draws a day on its color on both", () => {
    const day = { ...props, day: { month: "Dec", date: "16" } };
    const web = draw(WebKindDay, day);
    const phone = draw(PhoneKindDay, day);
    expect(partsOnWeb(kindMarkLook, web)).toEqual(["day", "month", "date"]);
    expect(partsOnPhone(kindMarkLook, phone)).toEqual(["day", "month", "date"]);
    expect(words(web)).toEqual(["Dec", "16"]);
    expect(words(phone)).toEqual(["Dec", "16"]);
  });
});

it("grows a day with the reader's text size, so its words stay on it", () => {
  const { height, minHeight } = kindMarkLook.parts.day.base as {
    height?: unknown;
    minHeight?: unknown;
  };
  expect([height, minHeight]).toEqual([undefined, "controlLarge"]);
});

it.each(TICKET_COLOURS)("wears %s as its ticket does", (color) => {
  const seen = (part: "stub" | "rest" | "bar") =>
    styleOnPhone(
      kindMarkLook,
      draw(part === "bar" ? PhoneKindBar : PhoneKindTicket, { color }),
      part,
    ).backgroundColor;
  expect(seen("stub")).toBe(ticket[color].stub);
  expect(seen("rest")).toBe(ticket[color].near);
  expect(seen("bar")).toBe(ticket[color].stub);
});
