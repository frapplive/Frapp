import { createElement, type ComponentType } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw as drawn,
  drawnAlike,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { phoneLook } from "../look/phone";
import { webLook } from "../look/web";
import { chatCardLook, type ChatCardLook } from "./chat-card.look";
import type { ChatCardProps } from "./chat-card.model";
import * as onPhone from "./chat-card.phone";
import {
  cardLineStates,
  cardSentenceStates,
  cardThingStates,
  cardTypeStates,
  chatCardStates,
} from "./chat-card.states";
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

describe("what else stands on it", () => {
  type Name = keyof typeof onWeb & keyof typeof onPhone;
  /** Draws it on both, holds them alike, and hands over the parts it drew. */
  const both = (name: Name, props: object) => {
    const web = drawn(onWeb[name] as ComponentType<object>, props);
    const phone = drawn(onPhone[name] as ComponentType<object>, props);
    const { onWeb: here, onPhone: there } = drawnAlike(
      chatCardLook,
      web,
      phone,
    );
    expect(here).toEqual(there);
    expect(words(web).join("")).toEqual(words(phone).join(""));
    return { parts: here.map(([part]) => part), web, phone };
  };

  it.each(Object.entries(cardTypeStates))("%s", (_, props) => {
    const { parts, web } = both("CardType", props);
    expect(parts).toEqual(["type", "state"]);
    expect(words(web).join("")).toBe(
      `${props.children} · ${props.state.words}`,
    );
  });

  it.each(Object.entries(cardSentenceStates))("%s", (_, props) => {
    const { parts, web } = both("CardSentence", props);
    expect(parts).toEqual(["sentence", ...props.says.map(() => "said")]);
    expect(words(web)).toEqual(props.says.map(({ words: said }) => said));
  });

  it("a member's words as quoted, and nothing for blank ones", () => {
    expect(both("CardQuote", { text: "Food bank" }).parts).toEqual([
      "quote",
      "quoted",
    ]);
    expect(both("CardQuote", { text: "  " }).parts).toEqual([]);
  });

  it("its last line, with what it opens at the end of it", () => {
    const end = createElement("hr");
    const { parts, web, phone } = both("CardFoot", {
      children: "5 votes",
      end,
    });
    expect(parts).toEqual(["beside", "line"]);
    for (const at of [web, phone])
      expect(at.findAllByType("hr")).toHaveLength(1);
    both("CardFoot", { children: "Couldn't load", over: null });
  });

  it("puts what it opens under a line that has little room left", () => {
    // At the largest text the link alone nearly fills the card.
    const { parts } = chatCardLook;
    expect(parts.beside.base.flexWrap).toBe("wrap");
    expect(parts.line.when?.place?.fills?.minWidth).toBe("rowPicker");
  });

  it("what the reader has done here", () => {
    expect(both("CardDone", { children: "You answered" }).parts).toEqual([
      "beside",
      "line",
    ]);
  });

  it.each(Object.entries(cardThingStates))("%s", (_, { props, draws }) => {
    const { parts, web, phone } = both("CardThing", props);
    expect(parts).toEqual(draws);
    // Why it can't be opened is never cut short.
    for (const line of web.findAllByType("p"))
      expect(line.props.className).not.toMatch(/truncate|line-clamp/);
    for (const line of phone.findAllByType(Text))
      expect(line.props.numberOfLines).toBeUndefined();
  });

  it("a card of rows: what it is, how many, and its parts", () => {
    const head = { symbol: "qrCode", title: "Sign-ups" };
    expect(both("CardHead", { ...head, count: 0 }).parts).toEqual([
      "head",
      "title",
      "line",
    ]);
    expect(both("CardHead", head).parts).toEqual(["head", "title"]);
    for (const rows of [true, false])
      expect(partsOnWeb(chatCardLook, both("CardPart", { rows }).web)).toEqual([
        "part",
      ]);
  });

  it("its buttons, and where a posted ticket stands", () => {
    expect(both("CardButtons", {}).parts).toEqual(["buttons"]);
    expect(both("CardStand", {}).parts).toEqual(["stand"]);
  });
});
