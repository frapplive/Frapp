import { createElement, type ReactNode } from "react";
import { Text } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { OnBackground, OnOwnBubble } from "../message-words/words-on";
import { recordPillLook } from "./record-pill.look";
import { RecordPill as PhonePill } from "./record-pill.phone";
import { recordPillStates } from "./record-pill.states";
import { RecordPill as WebPill } from "./record-pill.web";

vi.mock("next/link", () => ({ default: "a" }));

describe.each(Object.entries(recordPillStates))("%s", (_, state) => {
  it("looks and reads alike on both", () => {
    const web = draw(WebPill, state);
    const phone = draw(PhonePill, state);
    const { onWeb, onPhone } = drawnAlike(recordPillLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(said(phone));
  });
});

it("holds what it can't open to one line", () => {
  expect(
    said(draw(PhonePill, recordPillStates["one the reader can't open"]!)),
  ).toBe("a\u00a0document");
});

it.each([
  ["your own bubble", OnOwnBubble],
  ["a picture", OnBackground],
])("is filled solid on %s", (_, On) => {
  const event = recordPillStates["an event"]!;
  const Held = ({ children }: { children: ReactNode }) =>
    createElement(On, { value: true }, children);
  const fill = (children: ReactNode) =>
    styleOnPhone(recordPillLook, draw(Held, { children }), "frame")
      .backgroundColor;
  const plain = styleOnPhone(recordPillLook, draw(PhonePill, event), "frame");
  expect(fill(createElement(PhonePill, event))).not.toBe(plain.backgroundColor);
});

it("leaves a press and hold to the message, where a tap opens the record", () => {
  const event = recordPillStates["an event"]!;
  const hold = vi.fn();
  const held = (onOpen?: () => void) =>
    draw(PhonePill, { ...event, onOpen, onHold: hold }).findAllByType(Text)[0]!
      .props.onLongPress;
  held(vi.fn())();
  expect(hold).toHaveBeenCalledTimes(1);
  expect(held()).toBeUndefined();
});

// It stands on a conversation's wash, where faint words measure under 4.5:1.
it("says nothing faintly", () => {
  expect(JSON.stringify(recordPillLook.parts)).not.toContain("textFaint");
});
