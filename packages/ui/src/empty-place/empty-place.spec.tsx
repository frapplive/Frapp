import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { Button as PhoneButton } from "../button/button.phone";
import { Button as WebButton } from "../button/button.web";
import { EmptyArt as PhoneArt } from "../empty-art/empty-art.phone";
import { EmptyArt as WebArt } from "../empty-art/empty-art.web";
import { emptyPlaceLook } from "./empty-place.look";
import { PICTURE_TRACK } from "./empty-place.model";
import {
  EmptyPlace as PhonePlace,
  NothingFound as PhoneFound,
} from "./empty-place.phone";
import { emptyPlaceStates } from "./empty-place.states";
import {
  EmptyPlace as WebPlace,
  NothingFound as WebFound,
} from "./empty-place.web";

vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

describe.each(Object.entries(emptyPlaceStates))(
  "%s",
  (_, { props, draws, says }) => {
    it("draws its parts, its words and its picture, in one look on both", () => {
      const web = draw(WebPlace, props);
      const phone = draw(PhonePlace, props);
      expect(partsOnWeb(emptyPlaceLook, web)).toEqual(draws);
      expect(partsOnPhone(emptyPlaceLook, phone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(emptyPlaceLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
      const plus = props.onAdd !== undefined;
      expect(web.findByType(WebArt).props.plus).toBe(plus);
      expect(phone.findByType(PhoneArt).props.plus).toBe(plus);
    });
  },
);

/** The two ways to add on each side: the button, and the picture. */
const waysToAdd = (unmet: string | null) => {
  const onAdd = vi.fn();
  const props = { place: "photos", onAdd, unmet } as const;
  const web = draw(WebPlace, props);
  const phone = draw(PhonePlace, props);
  return {
    onAdd,
    buttons: [
      web.findByType(WebButton).props.onClick,
      phone.findByType(PhoneButton).props.onPress,
    ],
    pictures: [
      ...web
        .findAllByType("button")
        .filter(({ props: said }) => said["aria-hidden"])
        .map(({ props: said }) => said.onClick),
      ...phone
        .findAllByType(Pressable)
        .filter(({ props: said }) => said.accessible === false)
        .map(({ props: said }) => said.onPress),
    ],
  };
};

it("adds from the button and the picture, never with the press itself", () => {
  const { onAdd, buttons, pictures } = waysToAdd(null);
  expect(pictures).toHaveLength(2);
  for (const press of [...buttons, ...pictures]) press({});
  expect(onAdd.mock.calls).toEqual([[], [], [], []]);
});

it("stills the picture while the button can't be pressed", () => {
  expect(waysToAdd("Your plan is Late").pictures).toEqual([]);
});

it("records the picture's press by one name", () => {
  const drawn = draw(WebPlace, { place: "photos", onAdd: () => {} });
  const [picture] = drawn
    .findAllByType("button")
    .filter(({ props }) => props["aria-hidden"]);
  // The button beside it is the keyboard's.
  expect(picture!.props.tabIndex).toBe(-1);
  expect(Object.values(picture!.props)).toContain(PICTURE_TRACK);
});

it("names what a search looked for, with the way back", () => {
  const onClear = vi.fn();
  const props = { query: "zebra", onClear };
  const web = draw(WebFound, props);
  const phone = draw(PhoneFound, props);
  expect(words(web)).toEqual(['Nothing for "zebra"', "Clear search"]);
  expect(words(phone)).toEqual(words(web));
  web.findByType(WebButton).props.onClick();
  phone.findByType(PhoneButton).props.onPress();
  expect(onClear).toHaveBeenCalledTimes(2);
});
