import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { chatOfferLook } from "./chat-offer.look";
import {
  ChatOffers as PhoneOffers,
  ChatOffersComing as PhoneComing,
} from "./chat-offer.phone";
import { chatOfferStates } from "./chat-offer.states";
import {
  ChatOffers as WebOffers,
  ChatOffersComing as WebComing,
} from "./chat-offer.web";

describe.each(Object.entries(chatOfferStates))("%s", (_, { offers, draws }) => {
  it("looks and reads alike on both, with what takes each at its end", () => {
    const props = {
      offers: offers.map((offer) => ({ ...offer, end: createElement("hr") })),
    };
    const web = draw(WebOffers, props);
    const phone = draw(PhoneOffers, props);
    const { onWeb, onPhone } = drawnAlike(chatOfferLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(onWeb.map(([part]) => part)).toEqual(["all", ...draws]);
    expect(words(web)).toEqual(words(phone));
    expect(web.findAllByType("li")).toHaveLength(offers.length);
    for (const drawn of [web, phone])
      expect(drawn.findAllByType("hr")).toHaveLength(offers.length);
  });
});

it("rules every row off from the one over it, and not the first", () => {
  const { offers } = chatOfferStates["several, one no longer offered"]!;
  const web = draw(WebOffers, { offers });
  const phone = draw(PhoneOffers, { offers });
  const ruled = drawnAlike(chatOfferLook, web, phone)
    .onPhone.filter(([part]) => part === "row")
    .map(([, style]) => "borderTopWidth" in (style as object));
  expect(ruled).toEqual([false, true, true]);
});

it("holds a row for each while they are read, and says so once", () => {
  const props = { label: "Loading roles…", ids: ["a", "b"] };
  const web = draw(WebComing, props);
  const phone = draw(PhoneComing, props);
  const { onWeb, onPhone } = drawnAlike(chatOfferLook, web, phone);
  expect(onWeb).toEqual(onPhone);
  expect(onWeb.map(([part]) => part)).toEqual([
    "all",
    "row",
    "words",
    "row",
    "words",
  ]);
  expect(words(web)).toEqual([]);
  expect(words(phone)).toEqual([]);
  expect(web.findByProps({ role: "status" }).props["aria-label"]).toBe(
    props.label,
  );
  expect(
    phone.findAllByProps({ accessibilityLabel: props.label }).length,
  ).toBeGreaterThan(0);
});
