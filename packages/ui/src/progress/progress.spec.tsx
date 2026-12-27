import type { ComponentType } from "react";
import { color } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { progressLook } from "./progress.look";
import * as phone from "./progress.phone";
import {
  progressBarStates,
  progressRingStates,
  progressStepsStates,
} from "./progress.states";
import * as web from "./progress.web";

function drawsTheSame<P extends object>(
  states: Record<string, { props: P; draws: string[] }>,
  Web: ComponentType<P>,
  Phone: ComponentType<P>,
) {
  it.each(Object.entries(states))("%s", (_, { props, draws }) => {
    expect(partsOnWeb(progressLook, draw(Web, props))).toEqual(draws);
    expect(partsOnPhone(progressLook, draw(Phone, props))).toEqual(draws);
  });
}

describe("draws the same parts on both", () => {
  drawsTheSame(progressBarStates, web.ProgressBar, phone.ProgressBar);
  drawsTheSame(progressStepsStates, web.ProgressSteps, phone.ProgressSteps);
  drawsTheSame(progressRingStates, web.ProgressRing, phone.ProgressRing);
});

it("fills its share, and never past the end", () => {
  const widths = (name: string) =>
    draw(web.ProgressBar, progressBarStates[name]!.props)
      .findAll(({ props: { style } }) => style?.width)
      .map(({ props: { style } }) => style.width);
  expect(widths("some done")).toEqual(["25%"]);
  expect(widths("more than all of it")).toEqual(["100%"]);
  expect(widths("a time's yes, then its if needed")).toEqual(["50%", "20%"]);
});

it("marks as many steps done as are", () => {
  const done = draw(web.ProgressSteps, { done: 1, total: 3 }).findAll(
    ({ props: { className } }) => className?.includes("step--step-done"),
  );
  expect(done).toHaveLength(1);
});

it("starts a ring at the top and leaves the rest of it undrawn", () => {
  const { props } = draw(
    web.ProgressRing,
    progressRingStates["a ring half done"]!.props,
  ).findAll(({ props: { strokeDasharray } }) => strokeDasharray)[0]!;
  expect(props.transform).toBe("rotate(-90 10 10)");
  expect(props.strokeDashoffset).toBeCloseTo(Math.PI * 8.5);
});

it("draws over a picture in colors that show on one", () => {
  const { props } = progressRingStates["a photo going up"]!;
  expect(
    styleOnPhone(progressLook, draw(phone.ProgressRing, props), "track"),
  ).toMatchObject({ stroke: color.textOff });
});
