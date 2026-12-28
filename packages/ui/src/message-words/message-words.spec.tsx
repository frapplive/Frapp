import { createElement } from "react";
import { act } from "react-test-renderer";
import { Text } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { font, italicFont } from "@repo/theme/phone";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { messageWordsLook } from "./message-words.look";
import * as phone from "./message-words.phone";
import { messageMarksStates, messageWordsStates } from "./message-words.states";
import * as web from "./message-words.web";

vi.mock("next/link", () => ({ default: "a" }));

/** One of everything that can stand in a message's words. */
const onWeb = [
  createElement(web.MessageTitle, { key: 1, level: 1 }, "Plans"),
  createElement(web.MessageTitle, { key: 2, level: 2 }, "Friday"),
  createElement(web.MessageTitle, { key: 3, level: 3 }, "Food"),
  createElement(web.MessageLink, { key: 4, href: "https://frapp.live" }, "map"),
  createElement(web.MessageMention, { key: 5 }, "@Maya"),
  createElement(web.MessageCode, { key: 6 }, "code"),
  createElement(web.MessageMarks, { key: 7, marks: [{ says: "Edited" }] }),
];
const onPhone = [
  createElement(phone.MessageTitle, { key: 1, level: 1 }, "Plans"),
  createElement(phone.MessageTitle, { key: 2, level: 2 }, "Friday"),
  createElement(phone.MessageTitle, { key: 3, level: 3 }, "Food"),
  createElement(phone.MessageLink, { key: 4, onOpen: vi.fn() }, "map"),
  createElement(phone.MessageMention, { key: 5 }, "@Maya"),
  createElement(phone.MessageCode, { key: 6 }, "code"),
  createElement(phone.MessageMarks, { key: 7, marks: [{ says: "Edited" }] }),
];

describe.each(Object.entries(messageWordsStates))("%s", (_, state) => {
  it("looks alike on both, with all that stands in it", () => {
    const drawn = drawnAlike(
      messageWordsLook,
      draw(web.MessageWords, { ...state, children: onWeb }),
      draw(phone.MessageWords, { ...state, children: onPhone }),
    );
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    expect(drawn.onWeb).toHaveLength(8);
  });
});

it.each(Object.entries(messageMarksStates))(
  "marks one %s alike",
  (_, state) => {
    const drawn = drawnAlike(
      messageWordsLook,
      draw(web.MessageMarks, state),
      draw(phone.MessageMarks, state),
    );
    expect(drawn.onWeb).toEqual(drawn.onPhone);
  },
);

it("draws code apart from the words on a picture, and on your own bubble", () => {
  const fill = (root: ReturnType<typeof draw>) =>
    styleOnPhone(messageWordsLook, root, "code").backgroundColor;
  const code = createElement(phone.MessageCode, null, "code");
  const plain = fill(draw(phone.MessageWords, { children: code }));
  const own = fill(draw(phone.MessageWords, { own: true, children: code }));
  const Held = () => createElement(phone.OnBackground, { value: true }, code);
  expect(own).not.toBe(plain);
  expect(fill(draw(Held, {}))).toBe(own);
});

it("keeps the weight and slant of what a run stands in", () => {
  const italicInBold = draw(phone.MessageEmphasis, {
    bold: true,
    children: createElement(phone.MessageEmphasis, { italic: true }, "both"),
  }).findAllByType(Text);
  expect(italicInBold.map(({ props }) => props.style.fontFamily)).toEqual([
    font.bold,
    italicFont.bold,
  ]);
  const named = draw(phone.MessageEmphasis, {
    bold: true,
    children: createElement(phone.MessageMention, null, "@Maya"),
  });
  expect(styleOnPhone(messageWordsLook, named, "mention").fontFamily).toBe(
    font.bold,
  );
});

it("goes to who it names, where they can be opened", () => {
  const open = vi.fn();
  const onIt = draw(web.MessageMention, { onOpen: open, children: "@Maya" });
  const tapped = draw(phone.MessageMention, {
    onOpen: open,
    children: "@Maya",
  });
  act(() => {
    onIt.findByType("button").props.onClick({ currentTarget: null });
    tapped.findByType(Text).props.onPress();
  });
  expect(open).toHaveBeenCalledTimes(2);
  expect(
    draw(web.MessageMention, { children: "@Maya" }).findAllByType("button"),
  ).toEqual([]);
});

it("lays a block of code out on lines of its own", () => {
  const block = draw(web.MessageCode, { children: "one\ntwo" });
  expect(block.findByType("code").props.className).toContain("fr:w-full");
  expect(said(block)).toBe("one\ntwo");
});

it("leaves a press and hold on a link or a name to the message", () => {
  const hold = vi.fn();
  const held = { onOpen: vi.fn(), onHold: hold, children: "it" };
  for (const Run of [phone.MessageLink, phone.MessageMention])
    draw(Run, held).findByType(Text).props.onLongPress();
  expect(hold).toHaveBeenCalledTimes(2);
  expect(held.onOpen).not.toHaveBeenCalled();
});

// They stand on a conversation's wash, where faint words measure under 4.5:1.
it("says nothing faintly", () => {
  expect(JSON.stringify(messageWordsLook.parts)).not.toContain("textFaint");
});
