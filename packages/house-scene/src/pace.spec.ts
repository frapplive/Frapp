import { describe, expect, it } from "vitest";
import { Pace } from "./pace";

function run(pace: Pace, gap: number, pictures = 60, resting = true): boolean {
  for (let i = 0; i < pictures; i++) pace.frame(gap, resting);
  return pace.judge();
}

describe("sharpness", () => {
  it("stays as it is on a phone that keeps up", () => {
    const pace = new Pace();
    expect(run(pace, 16.7)).toBe(false);
    expect(pace.sharpness).toBe(2.5);
  });

  it("stays as it is when Low Power Mode holds the page at 30 a second", () => {
    const pace = new Pace();
    expect(run(pace, 33.4, 60, false)).toBe(false);
    expect(run(pace, 33.4)).toBe(false);
  });

  it("drops a step at a time at a steady 24 or 20 a second, and no further than the last", () => {
    const pace = new Pace();
    expect(run(pace, 41.7)).toBe(true);
    expect(pace.sharpness).toBe(1.75);
    expect(run(pace, 50)).toBe(true);
    expect(pace.sharpness).toBe(1.25);
    expect(run(pace, 50)).toBe(false);
    expect(pace.sharpness).toBe(1.25);
  });

  it("drops once a move that couldn't keep up is over, though standing still is easy", () => {
    const pace = new Pace();
    expect(run(pace, 45, 40, false)).toBe(true);
    expect(pace.sharpness).toBe(1.75);
  });

  it("goes back up once if the phone was only busy, and doesn't flap", () => {
    const pace = new Pace();
    run(pace, 70);
    expect(pace.sharpness).toBe(1.75);
    // Not until it has been seen to keep up on the move as well.
    expect(run(pace, 33.4)).toBe(false);
    expect(run(pace, 16.7, 40, false)).toBe(true);
    expect(pace.sharpness).toBe(2.5);
    run(pace, 70);
    run(pace, 33.4);
    expect(run(pace, 16.7, 40, false)).toBe(false);
    expect(pace.sharpness).toBe(1.75);
  });

  it("doesn't judge on a moment", () => {
    expect(run(new Pace(), 200, 10)).toBe(false);
  });
});

it("reports how it ran since it was last asked", () => {
  const pace = new Pace();
  run(pace, 16.7, 20);
  pace.frame(120.4, true);
  expect(pace.report()).toEqual({
    frames: 21,
    slow: 1,
    worst: 120,
    density: 2.5,
  });
  expect(pace.report().frames).toBe(0);
});
