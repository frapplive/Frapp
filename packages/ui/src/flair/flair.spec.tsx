import { createElement } from "react";
import { expect, it } from "vitest";
import { draw, drawnAlike, styleOnPhone } from "../../testing/parts";
import { flairLook } from "./flair.look";
import { FaceHat as PhoneHat, NameFlair as PhoneFlair } from "./flair.phone";
import { flairStates } from "./flair.states";
import { FaceHat as WebHat, NameFlair as WebFlair } from "./flair.web";

it.each(Object.entries(flairStates))("draws %s alike", (_, state) => {
  const { onWeb, onPhone } = drawnAlike(
    flairLook,
    draw(WebFlair, state),
    draw(PhoneFlair, state),
  );
  expect(onWeb).toEqual(onPhone);
});

it("lights a candle for each night", () => {
  const lit = (candles: number) =>
    draw(WebFlair, { candles }).findAll(
      ({ type }) => type === "path" || type === "circle",
    ).length;
  expect(lit(3)).toBeGreaterThan(lit(2));
});

it("sets both sides of a mark in a line of words", () => {
  const mark = draw(PhoneFlair, { candles: null, inline: true });
  expect(styleOnPhone(flairLook, mark, "mark").width).toBeGreaterThan(0);
});

it("lays the hat over whatever face holds it", () => {
  const Held = () =>
    createElement("span", { className: "fr:relative" }, createElement(WebHat));
  const { onWeb, onPhone } = drawnAlike(
    flairLook,
    draw(Held, {}),
    draw(PhoneHat, {}),
  );
  expect(onWeb).toEqual(onPhone);
});
