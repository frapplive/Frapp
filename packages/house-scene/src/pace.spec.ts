import { describe, expect, it } from "vitest";
import { Pace } from "./pace";

function run(pace: Pace, gap: number, work: number, pictures = 60): boolean {
  for (let i = 0; i < pictures; i++) pace.frame(gap, work);
  return pace.judge();
}

describe("sharpness", () => {
  it("stays as it is on a phone that keeps up", () => {
    const pace = new Pace();
    expect(run(pace, 16.7, 3)).toBe(false);
    expect(pace.sharpness).toBe(2.5);
  });

  it("stays as it is when Low Power Mode holds the page at 30 a second", () => {
    const pace = new Pace();
    expect(run(pace, 33.4, 4)).toBe(false);
  });

  it("drops a step at a time while the drawing is what's slow, and no further than the last", () => {
    const pace = new Pace();
    expect(run(pace, 30, 20)).toBe(true);
    expect(pace.sharpness).toBe(1.75);
    expect(run(pace, 30, 16)).toBe(true);
    expect(pace.sharpness).toBe(1.25);
    expect(run(pace, 30, 16)).toBe(false);
    expect(pace.sharpness).toBe(1.25);
  });

  it("goes back up once if the phone was only busy, and doesn't flap", () => {
    const pace = new Pace();
    run(pace, 70, 3);
    expect(pace.sharpness).toBe(1.75);
    expect(run(pace, 16.7, 2)).toBe(true);
    expect(pace.sharpness).toBe(2.5);
    run(pace, 70, 3);
    expect(run(pace, 16.7, 2)).toBe(false);
    expect(pace.sharpness).toBe(1.75);
  });

  it("doesn't judge on a moment", () => {
    expect(run(new Pace(), 200, 90, 10)).toBe(false);
  });
});

it("reports how it ran since it was last asked", () => {
  const pace = new Pace();
  run(pace, 16.7, 3, 20);
  pace.frame(120.4, 3);
  expect(pace.report()).toEqual({
    frames: 21,
    slow: 1,
    worst: 120,
    density: 2.5,
  });
  expect(pace.report().frames).toBe(0);
});
