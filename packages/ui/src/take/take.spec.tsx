import { AA_NORMAL, contrastRatio, paintOver, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { createElement } from "react";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { HoverWords } from "../hover-word/hover-word.web";
import { takeLook } from "./take.look";
import { Take as PhoneTake, TakePress as PhoneTakePress } from "./take.phone";
import { takeStates } from "./take.states";
import {
  type CardTake,
  Take as WebTake,
  TakePress as WebTakePress,
} from "./take.web";

vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

// A hover word waits on it.
vi.stubGlobal("window", globalThis);

describe.each(Object.entries(takeStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both", () => {
    expect(partsOnWeb(takeLook, draw(WebTake, props))).toEqual(draws);
    expect(partsOnPhone(takeLook, draw(PhoneTake, props))).toEqual(draws);
  });

  it("is faint while it can't be pressed", () => {
    const { opacity } = styleOnPhone(takeLook, draw(PhoneTake, props), "frame");
    expect(opacity ?? 1).toBe(props.held ? 0.38 : 1);
  });
});

it("can be read when it is quiet, on whichever ticket it stands", () => {
  const drawn = draw(PhoneTake, { word: "Add", quiet: true });
  const style = (part: "frame" | "word") => styleOnPhone(takeLook, drawn, part);
  for (const { near } of Object.values(ticket))
    expect(
      contrastRatio(
        parseHex(style("word").color as string)!,
        paintOver(style("frame").backgroundColor as string, parseHex(near)!),
      ),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});

describe("the press over a card's button", () => {
  const take = (rest: Partial<CardTake> = {}): CardTake => ({
    word: "Claim",
    label: "Claim Set up tables",
    track: "task: claim",
    unmet: null,
    pending: false,
    onPress: vi.fn(),
    ...rest,
  });
  const web = (props: CardTake) =>
    draw(HoverWords, {
      children: createElement(WebTakePress, { take: props }),
    }).findByType("button").props;
  const phone = (props: CardTake) =>
    draw(PhoneTakePress, { take: props }).findByType(Pressable).props;

  it("does what it says", () => {
    const said = take();
    expect(web(said)["aria-label"]).toBe(said.label);
    expect(phone(said).accessibilityLabel).toBe(said.label);
    web(said).onClick();
    phone(said).onPress();
    expect(said.onPress).toHaveBeenCalledTimes(2);
  });

  it.each([{ unmet: "Not your chapter" }, { pending: true }])(
    "does nothing while it can't: %o",
    (held) => {
      const said = take(held);
      const onWeb = web(said);
      const onPhone = phone(said);
      expect(onWeb["aria-disabled"]).toBe(true);
      expect(onPhone.accessibilityState.disabled).toBe(true);
      act(() => {
        onWeb.onClick();
        onPhone.onPress();
      });
      expect(said.onPress).not.toHaveBeenCalled();
    },
  );
});
