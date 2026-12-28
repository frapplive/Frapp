import { colorsOf } from "../look/phone";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Face as PhoneFace } from "../face/face.phone";
import { Face as WebFace } from "../face/face.web";
import { IconButton as PhoneButton } from "../icon-button/icon-button.phone";
import { IconButton as WebButton } from "../icon-button/icon-button.web";
import { composerQuoteLook } from "./composer-quote.look";
import { ComposerQuote as PhoneQuote } from "./composer-quote.phone";
import { composerQuoteStates } from "./composer-quote.states";
import { ComposerQuote as WebQuote } from "./composer-quote.web";

const both = (props: (typeof composerQuoteStates)[string]["props"]) => {
  const onRemove = vi.fn();
  return {
    onRemove,
    web: draw(WebQuote, { ...props, onRemove }),
    phone: draw(PhoneQuote, { ...props, onRemove }),
  };
};

describe.each(Object.entries(composerQuoteStates))(
  "%s",
  (_, { props, says, face }) => {
    it("says the same, in the same parts, on both", () => {
      const { web, phone } = both(props);
      expect(partsOnWeb(composerQuoteLook, web)).toEqual(
        partsOnPhone(composerQuoteLook, phone),
      );
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
      expect(web.findAllByType(WebFace)).toHaveLength(face ? 1 : 0);
      expect(phone.findAllByType(PhoneFace)).toHaveLength(face ? 1 : 0);
    });

    it("takes itself back off, unless its own send is out", () => {
      const { web, phone, onRemove } = both(props);
      const onWeb = web.findByType(WebButton).props;
      const onPhone = phone.findByType(PhoneButton).props;
      expect(onWeb.label).toBe(props.quote.remove);
      expect(onPhone.label).toBe(props.quote.remove);
      expect(Boolean(onWeb["aria-disabled"])).toBe(props.waits);
      expect(onPhone.disabled).toBe(props.waits);
      onWeb.onClick?.();
      expect(onRemove).toHaveBeenCalledTimes(props.waits ? 0 : 1);
    });
  },
);

it("draws an author's name in their role's color", () => {
  const { props } = composerQuoteStates["a reply, with its author's face"]!;
  const { web, phone } = both({
    ...props,
    quote: {
      ...props.quote,
      author: { src: null, tint: null, roleColor: "#8ab4f8" },
    },
  });
  expect(
    web.findAll(({ props: { style } }) => style?.color === "#8ab4f8").length,
  ).toBeGreaterThan(0);
  expect(styleOnPhone(composerQuoteLook, phone, "name").color).toBe("#8ab4f8");
});

it("is solid on the phone's glass, where quiet words would wash out", () => {
  const { props } =
    composerQuoteStates["an edit, whose words are in the field"]!;
  const { phone } = both(props);
  const { backgroundColor } = colorsOf({
    style: [styleOnPhone(composerQuoteLook, phone, "frame")],
  });
  expect(backgroundColor).toMatch(/^#/);
});
