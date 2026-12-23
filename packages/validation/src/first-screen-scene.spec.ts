import { describe, expect, it } from "vitest";
import {
  FIRST_SCREEN_ARRIVAL,
  FIRST_SCREEN_SCENE,
  firstScreenArrival,
} from "./first-screen-scene";

describe("the first screen's chapter in use", () => {
  const people = Object.keys(FIRST_SCREEN_SCENE.tint);

  it("gives everyone in the picture a colour of their own", () => {
    const seen = [
      ...FIRST_SCREEN_SCENE.posts.map((post) => post.from),
      ...FIRST_SCREEN_SCENE.posts.flatMap((post) =>
        post.card?.kind === "event" ? post.card.going : [],
      ),
      FIRST_SCREEN_SCENE.typing,
    ];
    for (const who of seen) expect(people, who).toContain(who);
    const slots = Object.values(FIRST_SCREEN_SCENE.tint);
    expect(new Set(slots).size).toBe(slots.length);
    // `faceTint` has six slots.
    for (const slot of slots) expect(slot).toBeLessThan(6);
  });

  it("shows a message, a meeting and a finished task, as its line says", () => {
    const kinds = FIRST_SCREEN_SCENE.posts.map((post) => post.card?.kind ?? null);
    expect(kinds).toEqual(["event", "task", null]);
    expect(FIRST_SCREEN_SCENE.label).toMatch(/message.*meeting.*task/);
  });

  it("brings each part in after the one before it", () => {
    expect(firstScreenArrival(0)).toBe(FIRST_SCREEN_ARRIVAL.first);
    expect(firstScreenArrival(3) - firstScreenArrival(2)).toBe(
      FIRST_SCREEN_ARRIVAL.between,
    );
  });
});
