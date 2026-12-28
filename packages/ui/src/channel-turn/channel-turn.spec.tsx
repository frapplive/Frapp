import type { ReactNode } from "react";
import { act } from "react-test-renderer";
import { Text } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { ASK_COPY } from "@repo/validation";
import { color } from "@repo/theme/tokens";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { IconButton as PhoneButton } from "../icon-button/icon-button.phone";
import { IconButton as WebButton } from "../icon-button/icon-button.web";
import { channelTurnLook } from "./channel-turn.look";
import { ChannelTurn as PhoneTurn } from "./channel-turn.phone";
import { channelTurnStates } from "./channel-turn.states";
import { ChannelTurn as WebTurn } from "./channel-turn.web";

vi.mock("../hover-word/hover-word.web", () => ({
  HoverWord: ({ children }: { children: ReactNode }) => children,
}));

const SAYS = `${ASK_COPY.name}. ${ASK_COPY.only_you}.`;

describe.each(Object.entries(channelTurnStates))("%s", (_, state) => {
  it("looks alike on both, and says it is for its asker alone", () => {
    const dismiss = vi.fn();
    const onDismiss = state.dismissable ? dismiss : undefined;
    const web = draw(WebTurn, { children: <p>Saturday</p>, onDismiss });
    const phone = draw(PhoneTurn, {
      children: <Text>Saturday</Text>,
      onDismiss,
    });
    const { onWeb, onPhone } = drawnAlike(
      channelTurnLook,
      web,
      phone,
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(said(phone));
    expect(said(web)).toContain(ASK_COPY.only_you);
    expect(web.findByType("article").props["aria-label"]).toBe(SAYS);
    expect(
      phone.findAll(({ props }) => props.accessibilityLabel === SAYS),
    ).not.toHaveLength(0);

    const webButtons = web.findAllByType(WebButton);
    const phoneButtons = phone.findAllByType(PhoneButton);
    const count = state.dismissable ? 1 : 0;
    expect(webButtons).toHaveLength(count);
    expect(phoneButtons).toHaveLength(count);
    act(() => {
      webButtons[0]?.props.onClick();
      phoneButtons[0]?.props.onPress();
    });
    expect(dismiss).toHaveBeenCalledTimes(count * 2);
  });
});

it("is a dark card in Frapp's gold, never a white one", () => {
  const phone = draw(PhoneTurn, { children: null });
  expect(styleOnPhone(channelTurnLook, phone, "frame")).toMatchObject({
    backgroundColor: color.pane,
    borderColor: color.houseGoldLine,
  });
});
