import { color, eventTypeColor } from "@repo/theme/tokens";
import type { ComponentType } from "react";
import { StyleSheet } from "react-native";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { describe, expect, it } from "vitest";
import type { ChatCardProps } from "./chat-card.model";
import { ChatCard as PhoneChatCard } from "./chat-card.phone";
import { chatCardStates } from "./chat-card.states";
import { ChatCard as WebChatCard } from "./chat-card.web";

const NAME = "chat-card";

function draw(Card: ComponentType<ChatCardProps>, props: object) {
  let drawn: ReactTestRenderer;
  act(() => {
    drawn = create(<Card {...props}>words</Card>);
  });
  return drawn!.root;
}

/** The parts drawn, by the class web gives each and the test ID the phone does. */
const PARTS = {
  web: (root: ReactTestInstance) =>
    root
      .findAll(({ type }) => typeof type === "string")
      .map(({ props }) => String(props.className).split(" ")[0]!)
      .map((at) => at.slice(`ui-${NAME}-`.length)),
  phone: (root: ReactTestInstance) => [
    ...new Set(
      root
        .findAll(({ props }) => typeof props.testID === "string")
        .map(({ props }) => props.testID.slice(`${NAME}.`.length)),
    ),
  ],
};

describe.each(Object.entries(chatCardStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(PARTS.web(draw(WebChatCard, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(PARTS.phone(draw(PhoneChatCard, props))).toEqual(draws);
  });
});

it("paints the stripe in the type's colour, or plain without one", () => {
  const painted = (stripe: ChatCardProps["stripe"]) => {
    const [at] = draw(PhoneChatCard, { stripe }).findAllByProps({
      testID: `${NAME}.stripe`,
    });
    return StyleSheet.flatten(at!.props.style).backgroundColor;
  };
  expect(painted("coral")).toBe(eventTypeColor.coral);
  expect(painted("plain")).toBe(color.lineStrong);
});
