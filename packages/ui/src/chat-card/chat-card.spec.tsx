import type { ComponentType } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { phoneLook } from "../look/phone";
import { webLook } from "../look/web";
import { chatCardLook, type ChatCardLook } from "./chat-card.look";
import type { ChatCardProps } from "./chat-card.model";
import { ChatCard as PhoneChatCard } from "./chat-card.phone";
import { chatCardStates } from "./chat-card.states";
import { ChatCard as WebChatCard } from "./chat-card.web";

const web = webLook<ChatCardLook>("chat-card");
const phone = phoneLook(chatCardLook);
type PartName = keyof typeof chatCardLook.parts;

function draw(Card: ComponentType<ChatCardProps>, props: object) {
  let drawn: ReactTestRenderer;
  act(() => {
    drawn = create(<Card {...props}>words</Card>);
  });
  // Only what reaches the screen: the page's own elements, on either side.
  return drawn!.root.findAll(({ type }) => typeof type === "string");
}

const styleOf = ({ style }: ReactTestInstance["props"]) =>
  JSON.stringify(StyleSheet.flatten(style));

describe.each(Object.entries(chatCardStates))("%s", (_, { props, draws }) => {
  const parts = Object.entries(draws) as [PartName, object][];

  it("draws its parts on web, each picked as it should be", () => {
    expect(
      draw(WebChatCard, props).map((at) => at.props.className as string),
    ).toEqual(parts.map(([part, picks]) => web(part, picks)));
  });

  it("draws its parts on the phone, each picked as it should be", () => {
    // `react-native-web` hands an element one resolved style, so the props a
    // drawing gave its view are read a level up, off the view itself.
    const views = draw(PhoneChatCard, props).map((at) => at.parent!.props);
    expect(views.map(styleOf)).toEqual(
      parts.map(([part, picks]) => styleOf(phone(part, picks))),
    );
  });
});
