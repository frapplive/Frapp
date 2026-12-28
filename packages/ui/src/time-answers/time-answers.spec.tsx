import { act } from "react";
import { Pressable, StyleSheet } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { AnswerMark as PhoneMark } from "../answer-mark/answer-mark.phone";
import { AnswerMark as WebMark } from "../answer-mark/answer-mark.web";
import { LinkButton as PhoneLink } from "../link-button/link-button.phone";
import { LinkButton as WebLink } from "../link-button/link-button.web";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { timeAnswersLook } from "./time-answers.look";
import { TIME_TRACKS } from "./time-answers.model";
import { TimeAnswers as PhoneTimes } from "./time-answers.phone";
import { timeAnswersStates } from "./time-answers.states";
import { TimeAnswers as WebTimes } from "./time-answers.web";

vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));

const alike = (web: ReactTestInstance, phone: ReactTestInstance) => {
  const { onWeb, onPhone } = drawnAlike(timeAnswersLook, web, phone);
  expect(onWeb).toEqual(onPhone);
  return onWeb.map(([part]) => part);
};
/** All it says, as read: web keeps its chevron with the last word. */
const said = (at: ReactTestInstance | string): string =>
  typeof at === "string" ? at : at.children.map(said).join("");
const covers = (props: Record<string, unknown>, tag: object) =>
  Object.entries(tag).every(([key, value]) => props[key] === value);
const ROW = [
  ...["row", "line", "time", "day", "counts", "clock", "bar", "answers"],
  ...["answer", "answer", "answer"],
];
const HEAD = [
  ...["head", "facts", "answers"],
  ...["heading", "headingWords", "heading", "headingWords"],
  ...["heading", "headingWords", "all"],
];

describe.each(Object.entries(timeAnswersStates))("%s", (_, state) => {
  const both = () => {
    const onAnswer = vi.fn();
    const onMake = vi.fn();
    const saidOf = vi.fn(() => [
      { label: "Yes", names: "You, Maya and Theo" },
      { label: "If needed", names: "Jordan" },
    ]);
    const props = { ...state, onAnswer, onMake, saidOf, foot: "4 answered" };
    return {
      onAnswer,
      onMake,
      saidOf,
      web: draw(WebTimes, props),
      phone: draw(PhoneTimes, props),
    };
  };
  const timesOn = (web: ReactTestInstance) =>
    web.findAll(
      ({ type, props }) => type === "button" && "aria-expanded" in props,
    );
  const timesOnPhone = (phone: ReactTestInstance) =>
    phone
      .findAllByType(Pressable)
      .filter(({ props }) => "expanded" in (props.accessibilityState ?? {}));

  it("looks and reads alike on both", () => {
    const { web, phone, saidOf } = both();
    expect(alike(web, phone)).toEqual([
      ...HEAD,
      ...state.rows.flatMap(() => ROW),
      "foot",
      "footWords",
    ]);
    expect(said(web)).toBe(said(phone));
    expect(saidOf).not.toHaveBeenCalled();
  });

  it("records each press by a name with no date in it", () => {
    const { web, phone } = both();
    const { time, answer } = TIME_TRACKS;
    const count = {
      [time]: state.rows.length,
      [answer]: 3 * state.rows.length,
    };
    for (const [name, many] of Object.entries(count)) {
      const onWeb = web.findAll(
        ({ type, props }) =>
          type === "button" && covers(props, pressAttributes(name)),
      );
      const onPhone = phone
        .findAllByType(Pressable)
        .filter(({ props }) => covers(props, pressTag(name)));
      expect([onWeb.length, onPhone.length]).toEqual([many, many]);
    }
  });

  it("shows who said what once a time is pressed", () => {
    const { web, phone, onMake } = both();
    act(() => timesOn(web)[0]!.props.onClick());
    act(() => timesOnPhone(phone)[0]!.props.onPress());
    const { makeLabel, id } = state.rows[0]!;
    const opened = ["said", "names", "lead", "names", "lead"];
    expect(alike(web, phone)).toEqual([
      ...HEAD,
      ...ROW,
      ...opened,
      ...(makeLabel ? ["make"] : []),
      ...ROW,
      "foot",
      "footWords",
    ]);
    expect(said(web)).toBe(said(phone));
    expect(words(web)).toContain("You, Maya and Theo");
    expect(timesOn(web)[0]!.props["aria-expanded"]).toBe(true);
    if (!makeLabel) return;
    web.findByType(WebLink).props.onClick();
    phone.findByType(PhoneLink).props.onPress();
    expect(onMake.mock.calls).toEqual([[id], [id]]);
  });

  it("holds the reader's answer, and takes one only while it can", () => {
    const { web, phone, onAnswer } = both();
    for (const drawn of [
      web.findAllByType(WebMark),
      phone.findAllByType(PhoneMark),
    ]) {
      const held = state.rows.flatMap(({ mine }) =>
        ["yes", "maybe", "no"].map((answer) => mine === answer),
      );
      expect(drawn.map(({ props }) => props.held)).toEqual(held);
      expect(drawn.every(({ props }) => props.off === !state.canAnswer)).toBe(
        true,
      );
    }
    const no = web.findAll(
      ({ type, props }) => type === "button" && "aria-pressed" in props,
    )[2]!.props;
    const phoneNo = phone.findByProps({ accessibilityLabel: no["aria-label"] });
    expect(no.disabled).toBe(!state.canAnswer);
    expect(phoneNo.props.disabled).toBe(!state.canAnswer);
    no.onClick();
    phoneNo.props.onPress();
    expect(onAnswer.mock.calls).toEqual([
      ["tue", "no"],
      ["tue", "no"],
    ]);
  });

  it("lights under a finger", () => {
    const { phone } = both();
    for (const { props } of phone.findAllByType(Pressable)) {
      const fill = (pressed: boolean) =>
        StyleSheet.flatten(props.style({ pressed })).backgroundColor;
      expect(fill(false)).not.toBe(fill(true));
    }
  });
});
