import { expect, it } from "vitest";
import { type Follower, follow } from "./maths";

it("sets off gently and lands without going past, whatever the pictures' pace", () => {
  for (const seconds of [1 / 120, 1 / 60, 1 / 20]) {
    const follower: Follower = { at: 0, speed: 0 };
    let last = 0;
    for (let time = 0; time < 1; time += seconds) {
      follow(follower, 100, seconds, 14);
      expect(follower.at).toBeGreaterThanOrEqual(last);
      expect(follower.at).toBeLessThanOrEqual(100);
      last = follower.at;
    }
    expect(last).toBeGreaterThan(99.9);
  }
  // The first picture covers less than the ones after it.
  const follower: Follower = { at: 0, speed: 0 };
  follow(follower, 100, 1 / 60, 14);
  const first = follower.at;
  follow(follower, 100, 1 / 60, 14);
  expect(follower.at - first).toBeGreaterThan(first);
});
