import type { ReactNode } from "react";
import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { foundMessageLook } from "./found-message.look";
import { FoundMessage as PhoneFound } from "./found-message.phone";
import { foundMessageStates } from "./found-message.states";
import { FoundMessage as WebFound } from "./found-message.web";

vi.mock("../hover-word/hover-word.web", () => ({
  HoverWord: ({ word, children }: { word: string; children: ReactNode }) => (
    <i data-word={word}>{children}</i>
  ),
}));

describe.each(Object.entries(foundMessageStates))("%s", (_, state) => {
  it("looks alike on both, and opens its message", () => {
    const open = vi.fn();
    const web = draw(WebFound, { ...state, onClick: open });
    const phone = draw(PhoneFound, { ...state, onPress: open });
    const { onWeb, onPhone } = drawnAlike(foundMessageLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    for (const part of [
      state.hit.author,
      state.hit.place ?? "",
      state.hit.text,
    ])
      expect(said(web)).toContain(part);
    act(() => {
      web.findByType("button").props.onClick();
      phone.findByType(Pressable).props.onPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

it("says the whole time under a pointer on its day", () => {
  const web = draw(WebFound, {
    ...foundMessageStates["in this conversation"]!,
    onClick: vi.fn(),
  });
  expect(web.findByType("i").props["data-word"]).toMatch(
    /^September \d+, 2026 at .+:42/,
  );
});

it("fills under a finger, for as long as it is down", () => {
  const phone = draw(PhoneFound, {
    ...foundMessageStates["in this conversation"]!,
    onPress: vi.fn(),
  });
  expect(styleOnPhone(foundMessageLook, phone, "frame")).not.toHaveProperty(
    "backgroundColor",
  );
  expect(
    drawnAlike(foundMessageLook, phone, phone, "press").onPhone[0]![1],
  ).toHaveProperty("backgroundColor");
});
