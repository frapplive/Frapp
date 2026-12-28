import { color } from "@repo/theme/tokens";
import { Pressable, Text } from "react-native";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { recapLook } from "./recap.look";
import { mentionsSaid } from "./recap.model";
import * as onPhone from "./recap.phone";
import { recapStates, type RecapState } from "./recap.states";
import * as onWeb from "./recap.web";

vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({ children }: { children: ReactElement }) => children,
}));
vi.mock("../menu/menu.phone", async () => {
  const { Pressable: Press } = await import("react-native");
  return {
    LongPress: ({
      label,
      style,
      onPress,
      children,
    }: {
      label: string;
      style: object;
      onPress: () => void;
      children: ReactElement;
    }) => (
      <Press
        testID="recap.line"
        accessibilityLabel={label}
        style={style}
        onPress={onPress}
      >
        {children}
      </Press>
    ),
  };
});

type Drawing = typeof onWeb | typeof onPhone;
const whole = ({ Recap, RecapLine, RecapFoot }: Drawing) =>
  function Whole({ lines, foot, ...card }: RecapState) {
    return (
      <Recap {...card}>
        {lines.map((line) => (
          <RecapLine key={line.says} {...line} small={card.small} />
        ))}
        {foot ? <RecapFoot {...foot} small={card.small} /> : null}
      </Recap>
    );
  };
const Web = whole(onWeb);
const Phone = whole(onPhone);

describe.each(Object.entries(recapStates))("%s", (_, state) => {
  it("looks alike on both, and says the same", () => {
    const web = draw(Web, state);
    const phone = draw(Phone, state);
    const drawn = drawnAlike(recapLook, web, phone);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    for (const { says, from } of state.lines) {
      expect(said(web)).toContain(says);
      expect(said(phone)).toContain(says);
      if (from) expect(said(phone)).toContain(from);
    }
  });
});

it("opens a line, named with where it was said", () => {
  const onPress = vi.fn();
  const state = recapStates["what mattered"]!;
  const line = { ...state.lines[0]!, onPress };
  draw(onWeb.RecapLine, line).findByType("button").props.onClick();
  const press = draw(onPhone.RecapLine, line).findByType(Pressable);
  press.props.onPress();
  expect(press.props.accessibilityLabel).toBe(`${line.says}, ${line.from}`);
  expect(onPress).toHaveBeenCalledTimes(2);
});

it("is red only where it asks for them, and says how often", () => {
  const [asks, other] = recapStates["a channel each"]!.lines;
  const ink = (line: typeof asks) =>
    styleOnPhone(recapLook, draw(onPhone.RecapLine, line!), "symbol").color;
  expect(ink(asks)).toBe(color.bad);
  expect(ink(other)).not.toBe(color.bad);
  const named = (line: typeof asks) =>
    draw(onPhone.RecapLine, line!).findByType(Pressable).props
      .accessibilityLabel;
  expect(named(asks)).toBe(
    "general, 2 mentions, Jordan: can you bring the tent?",
  );
  expect(named(other)).toBe("intramurals");
  expect(said(draw(onWeb.RecapLine, asks!))).toContain("2 mentions");
  expect(mentionsSaid({ mentions: 1 })).toBe("1 mention");
});

describe.each([false, true])("while it is made, small: %s", (small) => {
  it("holds the same room on both, and says so once", () => {
    const props = { small, label: "Loading what you missed" };
    const web = draw(onWeb.RecapLoading, props);
    const phone = draw(onPhone.RecapLoading, props);
    const drawn = drawnAlike(recapLook, web, phone);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    expect(web.findByProps({ role: "status" }).props["aria-label"]).toBe(
      props.label,
    );
    expect(phone.findAllByType(Text)).toHaveLength(0);
  });
});
