import { color, size } from "@repo/theme/phone";
import { paper } from "@repo/theme/paper";
import { createElement } from "react";
import { Pressable } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { REACH_CLASS } from "../focus/focus.web";
import { hoverWordRead } from "../hover-word/hover-word.model";
import { OnPlateProvider, type PlateSide } from "../stands-on/stands-on";
import { wordMarkLook } from "./word-mark.look";
import { lockMark, type WordMark as Mark } from "./word-mark.model";
import {
  LockMark as PhoneLock,
  WordMark as PhoneMark,
} from "./word-mark.phone";
import { wordMarkStates } from "./word-mark.states";
import { LockMark as WebLock, WordMark as WebMark } from "./word-mark.web";

const web = (is: Mark) => draw(WebMark, { is });
const phone = (is: Mark) => draw(PhoneMark, { is });

describe.each(Object.entries(wordMarkStates))("%s", (_, { is, draws }) => {
  it("draws its parts and its words, the same on both", () => {
    const onWeb = web(is);
    const onPhone = phone(is);
    expect(partsOnWeb(wordMarkLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(wordMarkLook, onPhone)).toEqual(draws);
    expect(words(onWeb)).toEqual(is.label ? [is.label] : []);
    expect(words(onPhone)).toEqual(is.label ? [is.label] : []);
    const alike = drawnAlike(wordMarkLook, onWeb, onPhone);
    expect(alike.onWeb).toEqual(alike.onPhone);
  });

  it("is a button a screen reader hears the word of", () => {
    const read = hoverWordRead(is);
    const button = web(is).findByType("button").props;
    expect(button["aria-label"]).toBe(read);
    // Never a form's own button: a press on it changes nothing.
    expect(button.type).toBe("button");
    const pressable = phone(is).findByType(Pressable).props;
    expect(pressable.accessibilityLabel).toBe(read);
    expect(pressable.accessibilityRole).toBe("button");
  });
});

it("answers a finger across 44, drawn at 28", () => {
  const { hitSlop } = phone(lockMark({})).findByType(Pressable).props;
  for (const [a, b] of [
    ["top", "bottom"],
    ["left", "right"],
  ])
    expect(
      size.statusButton + hitSlop[a!] + hitSlop[b!],
    ).toBeGreaterThanOrEqual(size.touch);
  expect(web(lockMark({})).findByType("button").props.className).toContain(
    REACH_CLASS,
  );
});

it("is larger and plainer beside a page's own name than beside a value", () => {
  const drawn = (state: string) => {
    const [path] = phone(wordMarkStates[state]!.is).findAll(
      ({ type }) => (type as unknown) === "Path",
    );
    const { className } = web(wordMarkStates[state]!.is).findByType(
      "svg",
    ).props;
    return { ink: path!.props.stroke, className };
  };
  const value = drawn("a lock beside a value");
  const title = drawn("a lock beside a page's name");
  expect([value.ink, title.ink]).toEqual([color.textFaint, color.textMuted]);
  expect(value.className).toContain("ui-symbol-frame--size-small");
  expect(title.className).toContain("ui-symbol-frame--size-regular");
  expect(title.className).toContain("ui-word-mark-ink--tone-quiet");
});

describe("a lock on a plate", () => {
  const on = (side: PlateSide, lock: Parameters<typeof createElement>[0]) =>
    draw(OnPlateProvider, { value: side, children: createElement(lock) });

  it.each([
    ["rest", paper.inkLightMuted],
    ["night", paper.inkLight],
    ["day", paper.ink],
  ] as const)("on its %s side is in that side's ink", (side, ink) => {
    const [path] = on(side, PhoneLock).findAll(
      ({ type }) => (type as unknown) === "Path",
    );
    expect(path!.props.stroke).toBe(ink);
    expect(
      on(side, WebLock).findByType("svg").props.className.split(" "),
    ).toContain(`ui-word-mark-ink--side-${side}`);
  });
});
