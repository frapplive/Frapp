import { color } from "@repo/theme/tokens";
import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { noticeStripLook } from "./notice-strip.look";
import { NoticeStrip as PhoneStrip } from "./notice-strip.phone";
import { noticeStripStates } from "./notice-strip.states";
import { NoticeStrip as WebStrip } from "./notice-strip.web";

describe.each(Object.entries(noticeStripStates))("%s", (_, state) => {
  it("looks alike and says the same on both, but for a floating bar's room", () => {
    const web = draw(WebStrip, { ...state, asks: <b>Do it</b> });
    const phone = draw(PhoneStrip, { ...state, asks: <Text>Do it</Text> });
    const { onWeb, onPhone } = drawnAlike(
      noticeStripLook,
      web,
      phone,
      undefined,
      state.card ? undefined : { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(said(phone)).toContain(state.title ?? state.line);
    expect(said(phone)).toBe(said(web));
  });
});

it("is amber while it waits on someone, and green once it is settled", () => {
  const ink = (state: string) =>
    styleOnPhone(
      noticeStripLook,
      draw(PhoneStrip, noticeStripStates[state]!),
      "symbol",
    ).color;
  expect(ink("waiting on someone")).toBe(color.warn);
  expect(ink("settled")).toBe(color.ok);
  expect(ink("a bar")).toBe(color.textMuted);
});

it("puts a dot between a title and its line, but never after a period", () => {
  const says = (state: string) =>
    said(draw(WebStrip, noticeStripStates[state]!));
  expect(says("a bar")).toContain("Viewing as Actives · Changes are off");
  expect(says("waiting on someone")).toContain(
    "Your council is pending approval. This usually",
  );
});
