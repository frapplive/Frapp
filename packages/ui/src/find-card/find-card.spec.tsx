import { size } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  said,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { findCardLook } from "./find-card.look";
import * as onPhone from "./find-card.phone";
import { findCardStates } from "./find-card.states";
import * as onWeb from "./find-card.web";

const row = { track: "find-chapter: start chapter", label: "Omega Tau" };

describe.each(Object.entries(findCardStates))("%s", (_, state) => {
  it("looks alike on both but for a finger's room, and opens what it names", () => {
    const open = vi.fn();
    const end = ({ Opens, FindPill }: typeof onPhone | typeof onWeb) =>
      state.pill ? <FindPill label={state.pill} /> : <Opens />;
    const web = draw(onWeb.FindRow, {
      ...row,
      onClick: open,
      children: [
        <onWeb.FindWords key="words" {...state.words} />,
        <i key="end">{end(onWeb)}</i>,
      ],
    });
    const phone = draw(onPhone.FindRow, {
      ...row,
      onPress: open,
      children: [
        <onPhone.FindWords key="words" {...state.words} />,
        <i key="end">{end(onPhone)}</i>,
      ],
    });
    const alike = drawnAlike(findCardLook, web, phone, undefined, {
      by: "touch",
    });
    expect(alike.onWeb).toEqual(alike.onPhone);
    expect(words(web)).toEqual(words(phone));
    expect(words(web)).toEqual(
      expect.arrayContaining(Object.values(state.words)),
    );
    const button = web.findByType("button").props;
    const press = phone.findByType(Pressable).props;
    expect(button).toMatchObject({
      "aria-label": row.label,
      ...pressAttributes(row.track),
    });
    expect(press).toMatchObject({
      accessibilityLabel: row.label,
      ...pressTag(row.track),
    });
    act(() => {
      button.onClick();
      press.onPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

it("takes less room for a line of its own words, and for one with a button", () => {
  const height = (at: ReturnType<typeof draw>) =>
    styleOnPhone(findCardLook, at, "row").minHeight;
  const onPress = vi.fn();
  expect(
    height(draw(onPhone.FindRow, { ...row, children: null, onPress })),
  ).toBe(size.rowLarge);
  expect(height(draw(onPhone.FindAdd, { ...row, onPress }))).toBe(
    size.composer,
  );
  const line = { ruled: true, children: null };
  const phone = draw(onPhone.FindLine, line);
  expect(height(phone)).toBe(size.composer);
  const alike = drawnAlike(findCardLook, draw(onWeb.FindLine, line), phone);
  expect(alike.onWeb).toEqual(alike.onPhone);
});

it("adds what was typed in one line, alike on both", () => {
  const web = draw(onWeb.FindAdd, { ...row, ruled: true, onClick: vi.fn() });
  const phone = draw(onPhone.FindAdd, {
    ...row,
    ruled: true,
    onPress: vi.fn(),
  });
  const alike = drawnAlike(findCardLook, web, phone);
  expect(alike.onWeb).toEqual(alike.onPhone);
  expect(words(phone)).toEqual([row.label]);
});

it("lights the one Enter takes on web, and a press leaves the cursor in the field", () => {
  const drawn = (lit: boolean) =>
    draw(onWeb.FindRow, {
      ...row,
      id: "line-0",
      lit,
      onClick: vi.fn(),
      children: null,
    }).findByType("button").props;
  expect(drawn(false).className).not.toContain("--is-lit");
  expect(drawn(true).className).toContain("--is-lit");
  expect(drawn(true).id).toBe("line-0");
  const preventDefault = vi.fn();
  drawn(false).onMouseDown({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
});

it("stands lifted off the house, and keeps its foot", () => {
  const card = { children: "Omega Tau", foot: "Add" };
  const web = (lifted: boolean) => draw(onWeb.FindCard, { ...card, lifted });
  expect(said(web(false))).toBe("Omega TauAdd");
  const shadow = (lifted: boolean) =>
    web(lifted)
      .findAllByType("div")[0]!
      .props.className.includes("--over-house");
  expect([shadow(false), shadow(true)]).toEqual([false, true]);
  const phone = draw(onPhone.FindCard, { children: null });
  expect(partsOnPhone(findCardLook, phone)).toEqual(["card"]);
  const alike = drawnAlike(findCardLook, web(true), phone);
  expect(alike.onWeb).toEqual(alike.onPhone);
});
