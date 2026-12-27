import { size } from "@repo/theme/phone";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Button as PhoneButton } from "../button/button.phone";
import { Button as WebButton } from "../button/button.web";
import { EdgeTaken } from "../edge/edge.phone";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { errorCardLook } from "./error-card.look";
import { ErrorCard as PhoneCard } from "./error-card.phone";
import { errorCardStates } from "./error-card.states";
import { ErrorCard as WebCard, StateCard } from "./error-card.web";

vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

describe.each(Object.entries(errorCardStates))(
  "%s",
  (_, { props, draws, says }) => {
    it("draws its parts and its words, in one look on both", () => {
      const web = draw(WebCard, props);
      const phone = draw(PhoneCard, props);
      expect(partsOnWeb(errorCardLook, web)).toEqual(draws);
      expect(partsOnPhone(errorCardLook, phone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(errorCardLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
      expect(web.findByType(WebSymbol).props.name).toBe("problem");
      expect(phone.findByType(PhoneSymbol).props.name).toBe("problem");
    });

    it("is said at once by a screen reader", () => {
      expect(
        draw(WebCard, props).findAllByProps({ role: "alert" }),
      ).not.toEqual([]);
      expect(
        draw(PhoneCard, props).findAllByProps({ accessibilityRole: "alert" }),
      ).not.toEqual([]);
    });
  },
);

it("tries again, and dims in place while it does", () => {
  const onRetry = vi.fn();
  const web = draw(WebCard, { onRetry, retrying: true }).findByType(WebButton);
  const phone = draw(PhoneCard, { onRetry, retrying: true }).findByType(
    PhoneButton,
  );
  for (const { props } of [web, phone]) expect(props.pending).toBe(true);
  web.props.onClick();
  phone.props.onPress();
  expect(onRetry).toHaveBeenCalledTimes(2);
});

it("is a plain card where nothing went wrong", () => {
  const card = draw(StateCard, { title: "Frapp needs JavaScript" });
  expect(card.findAllByType(WebSymbol)).toEqual([]);
  expect(card.findAllByProps({ role: "status" })).not.toEqual([]);
});

it("adds the screen's inset, and none where a box has", () => {
  const inset = (taken: boolean) =>
    styleOnPhone(
      errorCardLook,
      draw(EdgeTaken.Provider, { value: taken, children: <PhoneCard /> }),
      "frame",
    ).marginHorizontal;
  expect(inset(false)).toBe(size.screenInset);
  expect(inset(true)).toBe(0);
});
