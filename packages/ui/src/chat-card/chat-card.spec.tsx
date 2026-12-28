import type { ComponentType } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { draw as drawn, drawnAlike, words } from "../../testing/parts";
import { phoneLook } from "../look/phone";
import { webLook } from "../look/web";
import { chatCardLook, type ChatCardLook } from "./chat-card.look";
import type { ChatCardProps } from "./chat-card.model";
import * as onPhone from "./chat-card.phone";
import { cardLineStates, chatCardStates } from "./chat-card.states";
import * as onWeb from "./chat-card.web";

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
      draw(onWeb.ChatCard, props).map((at) => at.props.className as string),
    ).toEqual(parts.map(([part, picks]) => web(part, picks)));
  });

  it("draws its parts on the phone, each picked as it should be", () => {
    // `react-native-web` hands an element one resolved style, so the props a
    // drawing gave its view are read a level up, off the view itself.
    const views = draw(onPhone.ChatCard, props).map((at) => at.parent!.props);
    expect(views.map(styleOf)).toEqual(
      parts.map(([part, picks]) => styleOf(phone(part, picks))),
    );
  });
});

describe("the lines on it", () => {
  const alike = (web: ReactTestInstance, phone: ReactTestInstance) => {
    const both = drawnAlike(chatCardLook, web, phone);
    expect(both.onWeb).toHaveLength(1);
    expect(both.onWeb).toEqual(both.onPhone);
    expect(words(web)).toEqual(words(phone));
  };

  it.each(Object.entries(cardLineStates))("%s", (_, state) => {
    const props = { ...state, children: "Closes tonight" };
    alike(drawn(onWeb.CardLine, props), drawn(onPhone.CardLine, props));
  });

  it("what it is, and its title", () => {
    const type = { children: "Poll" };
    alike(drawn(onWeb.CardType, type), drawn(onPhone.CardType, type));
    const title = { text: "Which weekend?" };
    alike(drawn(onWeb.CardTitle, title), drawn(onPhone.CardTitle, title));
  });
});
