import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { forwardedCardLook } from "./forwarded-card.look";
import { bylineOf } from "./forwarded-card.model";
import { ForwardedCard as PhoneCard } from "./forwarded-card.phone";
import { forwardedCardStates } from "./forwarded-card.states";
import { ForwardedCard as WebCard } from "./forwarded-card.web";

describe.each(Object.entries(forwardedCardStates))(
  "%s",
  (_, { props, draws }) => {
    it("looks and reads alike on both", () => {
      const all = { ...props, children: createElement("hr") };
      const web = draw(WebCard, all);
      const phone = draw(PhoneCard, all);
      const { onWeb, onPhone } = drawnAlike(forwardedCardLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(onWeb.map(([part]) => part)).toEqual(draws);
      expect(words(web)).toEqual(words(phone));
      // Nothing of a message this reader can't see.
      const shown = props.instead ? 0 : 1;
      for (const drawn of [web, phone])
        expect(drawn.findAllByType("hr")).toHaveLength(shown);
      if (props.instead) expect(words(web)).not.toContain(props.author);
    });
  },
);

it("says when and where only as far as they are known", () => {
  expect(bylineOf({ when: "Today", channel: "social" })).toBe(
    "Today · in #social",
  );
  expect(bylineOf({ when: null, channel: "social" })).toBe("in #social");
  expect(bylineOf({})).toBe("");
});
