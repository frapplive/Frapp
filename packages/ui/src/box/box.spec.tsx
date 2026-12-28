import type { PaperBox } from "@repo/hooks/paper-box";
import { size } from "@repo/theme/phone";
import { Pressable, StyleSheet } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb } from "../../testing/parts";
import { boxLook } from "./box.look";
import { BoxPress as PhoneBoxPress, TickBox as PhoneBox } from "./box.phone";
import { boxStates } from "./box.states";
import { BoxPress as WebBoxPress, TickBox as WebBox } from "./box.web";

describe.each(Object.entries(boxStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(boxLook, draw(WebBox, props))).toEqual(draws);
    expect(partsOnPhone(boxLook, draw(PhoneBox, props))).toEqual(draws);
  });
});

describe("the press over a box", () => {
  const box = (rest: Partial<PaperBox> = {}): PaperBox => ({
    done: false,
    label: "Tick Set up tables",
    track: "task: tick",
    onPress: vi.fn(),
    ...rest,
  });

  it.each([true, false])("is a tick that says how it stands: %s", (done) => {
    const said = box({ done });
    const web = draw(WebBoxPress, { box: said }).findByType("button").props;
    const phone = draw(PhoneBoxPress, { box: said }).findByType(Pressable);
    expect(web).toMatchObject({
      role: "checkbox",
      "aria-checked": done,
      "aria-label": said.label,
    });
    expect(phone.props).toMatchObject({
      accessibilityRole: "checkbox",
      accessibilityLabel: said.label,
    });
    expect(phone.props.accessibilityState.checked).toBe(done);
    web.onClick();
    phone.props.onPress();
    expect(said.onPress).toHaveBeenCalledTimes(2);
  });

  it("is off where the box is only theirs to see", () => {
    const said = { box: box({ held: true }) };
    expect(draw(WebBoxPress, said).findByType("button").props.disabled).toBe(
      true,
    );
    expect(draw(PhoneBoxPress, said).findByType(Pressable).props.disabled).toBe(
      true,
    );
  });

  it("reaches as far as a finger needs", () => {
    const at = (over?: "corner") =>
      StyleSheet.flatten(
        draw(PhoneBoxPress, { box: box(), over }).findByType(Pressable).props
          .style,
      ) as { width: number; height?: number };
    expect(at().width).toBeGreaterThanOrEqual(size.touch);
    expect(at("corner").width).toBeGreaterThanOrEqual(size.touch);
    expect(at("corner").height).toBeGreaterThanOrEqual(size.touch);
  });
});
