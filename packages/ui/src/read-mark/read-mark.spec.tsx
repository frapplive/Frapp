import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { readMarkLook } from "./read-mark.look";
import * as phone from "./read-mark.phone";
import { readMarkStates } from "./read-mark.states";
import * as web from "./read-mark.web";

describe.each(Object.entries(readMarkStates))("%s", (_, state) => {
  it.each(["ReadMark", "ReadLine"] as const)("%s is alike on both", (it) => {
    const onTheWeb = draw(web[it], state);
    const onThePhone = draw(phone[it], state);
    const { onWeb, onPhone } = drawnAlike(readMarkLook, onTheWeb, onThePhone);
    expect(onWeb).toEqual(onPhone);
    expect(words(onTheWeb)).toEqual(words(onThePhone));
  });
});

it.each([
  ["sent", "check"],
  ["read", "readAll"],
] as const)("draws %s as %s", (status, symbol) => {
  expect(
    draw(web.ReadMark, { status })
      .findAll(({ type }) => type === "svg")
      .map((at) => at.props["data-symbol"]),
  ).toEqual([symbol]);
});
