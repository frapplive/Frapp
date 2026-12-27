import { accent, color } from "@repo/theme/phone";
import { paper } from "@repo/theme/paper";
import { LOCKED_WORDS } from "@repo/validation";
import { createElement } from "react";
import { Switch as NativeSwitch } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnWeb, words } from "../../testing/parts";
import { LockedHere } from "../locked/locked-here";
import { partClass, pickClass } from "../look/class-name";
import { colorsOf, phoneLook } from "../look/phone";
import { OnPlateProvider, type PlateSide } from "../stands-on/stands-on";
import { switchLook } from "./switch.look";
import { switchInk, type SwitchProps } from "./switch.model";
import { Switch as PhoneSwitch } from "./switch.phone";
import { switchStates } from "./switch.states";
import { Switch as WebSwitch } from "./switch.web";

vi.mock("expo-haptics", () => ({ selectionAsync: vi.fn(async () => {}) }));

const flips = vi.fn();
const said = { label: "Pinned", onCheckedChange: flips };
const on = (
  side: PlateSide | null,
  drawing: (props: SwitchProps) => unknown,
  props: SwitchProps,
) =>
  draw(OnPlateProvider, {
    value: side,
    children: createElement(drawing as typeof WebSwitch, props),
  });

describe.each(Object.entries(switchStates))("%s", (_, { props, on: side }) => {
  const full = { ...said, ...props };
  const web = () => on(side, WebSwitch, full).findByType("button").props;
  const phone = () =>
    on(side, PhoneSwitch, full).findByType(NativeSwitch).props;

  it("is a switch that says which way it is, the same on both", () => {
    expect(web()).toMatchObject({
      role: "switch",
      "aria-label": "Pinned",
      "aria-checked": props.checked,
    });
    expect(Boolean(web().disabled)).toBe(props.disabled ?? false);
    expect(phone()).toMatchObject({
      accessibilityRole: "switch",
      accessibilityLabel: "Pinned",
      value: props.checked,
      disabled: props.disabled ?? false,
    });
  });

  it("wears one look's colors on both", () => {
    const ink = switchInk(props.checked, side);
    const drawn = on(side, WebSwitch, full);
    expect(partsOnWeb(switchLook, drawn)).toEqual(["track", "knob"]);
    for (const part of ["track", "knob"] as const) {
      const at = partClass("switch", part);
      const { className } = drawn.find(
        ({ props: { className } }) => String(className).split(" ")[0] === at,
      ).props;
      expect(className.includes(`${at}--`)).toBe(ink !== undefined);
      if (ink) expect(className).toContain(pickClass(at, "ink", ink));
    }
    const ui = phoneLook(switchLook);
    const paint = (part: "track" | "knob") =>
      colorsOf(ui(part, { ink })).backgroundColor;
    const { trackColor, thumbColor } = phone();
    expect(trackColor[String(props.checked)]).toBe(paint("track"));
    expect(thumbColor).toBe(paint("knob"));
  });
});

it("is the chapter's color when on, and a plate's ink where that is lost", () => {
  const ui = phoneLook(switchLook);
  const track = (checked: boolean, side: PlateSide | null) =>
    colorsOf(ui("track", { ink: switchInk(checked, side) })).backgroundColor;
  expect(track(true, null)).toBe(accent.primary);
  expect(track(true, "rest")).toBe(accent.primary);
  expect(track(true, "day")).toBe(paper.ink);
  expect(track(true, "night")).toBe(paper.inkLight);
  expect(track(false, null)).toBe(color.fillActive);
});

it("has its knob at the end of the track when it is on, on web", () => {
  const knob = (checked: boolean) =>
    draw(WebSwitch, { ...said, checked }).find(({ props: { className } }) =>
      String(className).startsWith(partClass("switch", "knob")),
    ).props.className;
  expect(knob(true)).toContain("fr:translate-x-4");
  expect(knob(false)).toContain("fr:translate-x-0");
});

it("flips the moment it is pressed", () => {
  const props = { ...said, checked: true };
  draw(WebSwitch, props).findByType("button").props.onClick();
  draw(PhoneSwitch, props).findByType(NativeSwitch).props.onValueChange(false);
  expect(flips.mock.calls).toEqual([[false], [false]]);
});

describe("one the viewer can't change", () => {
  it.each([
    [true, LOCKED_WORDS.on],
    [false, LOCKED_WORDS.off],
  ])("is a fact, never a greyed switch: %s", (checked, word) => {
    const props = { ...said, checked, locked: true };
    const onWeb = draw(WebSwitch, props);
    const onPhone = draw(PhoneSwitch, props);
    expect(words(onWeb)).toEqual([word]);
    expect(words(onPhone)).toEqual([word]);
    expect(onWeb.findAllByProps({ role: "switch" })).toEqual([]);
    expect(onPhone.findAllByType(NativeSwitch)).toEqual([]);
  });

  it("says the page's own reason over its own", () => {
    const drawn = draw(LockedHere, {
      value: "Read only",
      children: createElement(WebSwitch, {
        ...said,
        checked: true,
        locked: "Your rank or higher",
      }),
    });
    expect(drawn.findByType("button").props["aria-label"]).toBe("Read only");
  });
});
