import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { turnLook } from "./turn.look";
import * as phone from "./turn.phone";
import { questionStates, readStepStates, sourceStates } from "./turn.states";
import * as web from "./turn.web";

type Drawing = ComponentType<Record<string, unknown>>;
const DRAWN = [
  ["Question", questionStates],
  ["ReadStep", readStepStates],
  ["Source", sourceStates],
] as const;

describe.each(
  DRAWN.flatMap(([name, states]) =>
    Object.entries(states).map(
      ([state, { props, draws }]) => [state, name, props, draws] as const,
    ),
  ),
)("%s (%s)", (_, name, props, draws) => {
  const on = (side: object) =>
    draw((side as Record<string, Drawing>)[name]!, { ...props });

  it("draws its parts on web", () => {
    expect(partsOnWeb(turnLook, on(web))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(turnLook, on(phone))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(on(phone))).toEqual(words(on(web)));
  });
});

it("says a thing was made to someone who can't see the check", () => {
  expect(
    draw(web.Done, { icon: "v", children: "Task created" }).findByProps({
      role: "status",
    }),
  ).toBeTruthy();
  expect(
    draw(phone.Done, { icon: "v", children: "Task created" }).findAllByProps({
      accessibilityLiveRegion: "polite",
    }).length,
  ).toBeGreaterThan(0);
});
