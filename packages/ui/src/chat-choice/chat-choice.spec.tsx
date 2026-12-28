import { Pressable, StyleSheet } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, styleOnPhone, words } from "../../testing/parts";
import { ChoiceMark as PhoneMark } from "../choice-mark/choice-mark.phone";
import { ChoiceMark as WebMark } from "../choice-mark/choice-mark.web";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { ProgressBar as PhoneBar } from "../progress/progress.phone";
import { ProgressBar as WebBar } from "../progress/progress.web";
import { chatChoiceLook } from "./chat-choice.look";
import { CHOICE_TRACK } from "./chat-choice.model";
import {
  ChatChoice as PhoneChoice,
  ChatChoices as PhoneAll,
} from "./chat-choice.phone";
import { chatChoiceStates } from "./chat-choice.states";
import {
  ChatChoice as WebChoice,
  ChatChoices as WebAll,
} from "./chat-choice.web";

const alike = (web: ReactTestInstance, phone: ReactTestInstance) => {
  const { onWeb, onPhone } = drawnAlike(chatChoiceLook, web, phone);
  // The phone's mark grows with its text size, by a height of its own.
  expect(onWeb).toEqual(onPhone);
  return onWeb.map(([part]) => part);
};

describe.each(Object.entries(chatChoiceStates))("%s", (_, { props, draws }) => {
  const both = () => {
    const press = vi.fn();
    return {
      press,
      web: draw(WebChoice, { ...props, onClick: press }),
      phone: draw(PhoneChoice, { ...props, onPress: press }),
    };
  };

  it("looks and reads alike on both", () => {
    const { web, phone } = both();
    expect(alike(web, phone)).toEqual(draws);
    const shown = [props.label, props.count, props.names].filter(Boolean);
    expect(words(phone)).toEqual(shown);
    // Web says how it stands in words of its own, off the screen.
    expect(words(web).filter((said) => said !== props.spoken)).toEqual(shown);
  });

  it("leads with a mark only where one is picked, and shows its share", () => {
    const { web, phone } = both();
    const marks = props.pick === "take" ? 0 : 1;
    expect(web.findAllByType(WebMark)).toHaveLength(marks);
    expect(phone.findAllByType(PhoneMark)).toHaveLength(marks);
    const bar = [web.findAllByType(WebBar), phone.findAllByType(PhoneBar)];
    for (const found of bar) {
      expect(found.map((at) => at.props.share)).toEqual(
        props.share == null ? [] : [props.share],
      );
      expect(found[0]?.props.tone).toBe(
        props.held ? undefined : found.length ? "others" : undefined,
      );
    }
  });

  it("is said, and takes a press, only as it stands", () => {
    const { web, phone, press } = both();
    const button = web.findByType("button").props;
    const at = phone.findByType(Pressable).props;
    expect(button["aria-label"]).toBe(props.says);
    expect(at.accessibilityLabel).toBe(props.says);
    expect(button).toMatchObject(pressAttributes(CHOICE_TRACK[props.pick]));
    expect(at).toMatchObject(pressTag(CHOICE_TRACK[props.pick]));
    // How full it is, for whoever can't see its bar.
    expect(at.accessibilityValue?.text).toBe(props.spoken);
    if (props.spoken) {
      const told = web.findByProps({ id: button["aria-describedby"] });
      expect(words(told)).toEqual([props.spoken]);
    }
    expect(button.disabled).toBe(props.off);
    expect(at.disabled).toBe(props.off);
    const held = props.pick === "take" ? "aria-pressed" : "aria-checked";
    expect(button[held]).toBe(props.held);
    expect(at.accessibilityState).toEqual({
      [props.pick === "take" ? "selected" : "checked"]: props.held,
      disabled: props.off,
    });
    button.onClick();
    at.onPress();
    expect(press).toHaveBeenCalledTimes(2);
  });
});

const poll = chatChoiceStates["a poll's option"]!.props;
const place = chatChoiceStates["a place with a limit"]!.props;

it("lights under a finger", () => {
  const { style } = draw(PhoneChoice, { ...poll, onPress: vi.fn() }).findByType(
    Pressable,
  ).props;
  const fill = (pressed: boolean) =>
    StyleSheet.flatten(style({ pressed })).backgroundColor;
  expect(fill(false)).toBeUndefined();
  expect(fill(true)).toBeDefined();
});

it("says a place no one can take any more faintly, and never the reader's own", () => {
  const ink = (more: object) =>
    styleOnPhone(
      chatChoiceLook,
      draw(PhoneChoice, { ...place, ...more, onPress: vi.fn() }),
      "label",
    ).color;
  expect(ink({ gone: true })).not.toBe(ink({}));
  expect(ink({ gone: true, held: true })).toBe(ink({}));
});

it("tells web why nothing can be answered, unless it has more to say", () => {
  const described = (more: object) =>
    draw(WebChoice, {
      ...poll,
      ...more,
      toldBy: "why",
      onClick: vi.fn(),
    }).findByType("button").props["aria-describedby"];
  expect(described({})).toBe("why");
  expect(described({ spoken: "3 of 5" })).not.toBe("why");
});

it.each([
  ["one", "radiogroup"],
  ["any", "group"],
  ["take", "group"],
] as const)("its rows are a %s's %s on web", (pick, role) => {
  const web = draw(WebAll, { pick, titledBy: "title", children: null });
  expect(alike(web, draw(PhoneAll, { pick, children: null }))).toEqual(["all"]);
  const { props } = web.findByType("div");
  expect([props.role, props["aria-labelledby"]]).toEqual([role, "title"]);
});
