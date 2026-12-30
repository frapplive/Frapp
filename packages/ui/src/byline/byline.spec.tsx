import { act } from "react-test-renderer";
import { Text } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  said,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { bylineLook } from "./byline.look";
import { Byline as PhoneByline, LeadName as PhoneLead } from "./byline.phone";
import { bylineStates } from "./byline.states";
import {
  Byline as WebByline,
  LeadName as WebLead,
  SentTime,
} from "./byline.web";

const SENT = { sentAt: "2026-03-06T21:12:00Z" };

describe.each(Object.entries(bylineStates))("%s", (_, state) => {
  it("looks alike on both", () => {
    const { onWeb, onPhone } = drawnAlike(
      bylineLook,
      draw(WebByline, { ...state, ...SENT, tint: null }),
      draw(PhoneByline, { ...state, tint: null }),
    );
    expect(onWeb).toEqual(onPhone);
  });
});

it("draws the name in its role's color", () => {
  const maya = bylineStates["a role's color, and holly"]!;
  const web = draw(WebByline, { ...maya, ...SENT });
  expect(
    web.findByProps({ "data-slot": "author-name" }).props.style.color,
  ).toBe(maya.tint);
  expect(styleOnPhone(bylineLook, draw(PhoneByline, maya), "name").color).toBe(
    maya.tint,
  );
});

it("tells your own by its side, and says whose it is on web alone", () => {
  const own = bylineStates["over your own bubble"]!;
  expect(words(draw(PhoneByline, own))).toEqual(["4:14 PM"]);
  const web = draw(WebByline, { ...own, ...SENT });
  expect(web.findByProps({ className: "fr:sr-only" }).children).toEqual([
    "You",
  ]);
});

it("puts whose chapter they speak for between the name and the time", () => {
  const { tag, ...tess } = bylineStates["someone from another chapter"]!;
  const read = "Tess Vaughn|ΔΝΡ|President|4:12 PM";
  const at = { ...tess, tag, ...SENT };
  expect(words(draw(PhoneByline, at)).join("|")).toBe(read);
  const web = words(draw(WebByline, at));
  expect(web.filter((said) => !String(said).includes(",")).join("|")).toBe(
    read,
  );
  for (const lead of [draw(WebLead, at), draw(PhoneLead, at)])
    expect(said(lead).replaceAll("\u00a0", " ")).toMatch(
      /Tess Vaughn.*ΔΝΡ *President/,
    );
  // Your side says whose yours is, so it has no name for a tag to follow.
  for (const own of [WebByline, PhoneByline])
    expect(words(draw(own, { ...at, own: true })).join()).not.toContain("ΔΝΡ");
});

it("opens the sender from their name, over the words or leading them", () => {
  const open = vi.fn();
  const who = { name: "Maya Kim", onOpen: open };
  const onWeb = [
    draw(WebByline, { ...who, time: "4:12 PM", ...SENT }),
    draw(WebLead, who),
  ];
  act(() => {
    for (const web of onWeb) {
      web.findByType("button").props.onClick({ currentTarget: null });
    }
  });
  const lead = draw(PhoneLead, { ...who, time: "4:12 PM" });
  expect(said(lead)).toBe("4:12 PM Maya Kim ");
  act(() =>
    lead
      .findAllByType(Text)
      .find(({ props }) => props.onPress)!
      .props.onPress(),
  );
  expect(open).toHaveBeenCalledTimes(3);
});

it("is smaller as the clock in a row's margin", () => {
  const time = (gutter: boolean) =>
    draw(SentTime, { ...SENT, time: "4:12 PM", gutter }).findByType("time")
      .props.className;
  expect(time(true)).not.toBe(time(false));
});

// It stands on a conversation's wash, where faint words measure under 4.5:1.
it("says nothing faintly", () => {
  expect(JSON.stringify(bylineLook.parts)).not.toContain("textFaint");
});
