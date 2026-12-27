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
  KindTicket as PhoneKindTicket,
} from "./kind-mark.phone";
import { KIND_TICKET_DRAWS, kindMarkStates } from "./kind-mark.states";
import {
  KindBar as WebKindBar,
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
