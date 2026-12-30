"use client";

import { drawArt, type DrawnArt } from "@repo/theme/drawing";
import { STRING_LIGHTS, STRING_LIGHTS_SCENE } from "@repo/theme/string-lights";
import { timing } from "@repo/theme/tokens";
import { type ReactNode, useId, useMemo } from "react";
import { Drawing } from "../drawing/drawing.web";
import {
  type AppMark,
  lightsMarks,
  type StringLightsProps,
} from "./string-lights.model";

const LIGHTS = STRING_LIGHTS.wide;
const MARKS = lightsMarks(LIGHTS);

/** Claude and Frapp under one string of lights, as wide as its box. */
export function StringLights({ lit }: StringLightsProps) {
  const id = useId();
  const drawn = useMemo(
    () => ({
      night: drawArt(LIGHTS.night, `${id}night`, false),
      lights: drawLights(LIGHTS.lights, id),
      tiles: drawArt(LIGHTS.tiles, `${id}tiles`, false),
    }),
    [id],
  );
  return (
    <svg
      viewBox={`0 0 ${LIGHTS.width} ${LIGHTS.height}`}
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-lit={lit || undefined}
      className="fr:block fr:h-auto fr:w-full"
    >
      <Drawing art={drawn.night} />
      <Lights art={drawn.lights} lit={lit} />
      <Drawing art={drawn.tiles} />
      {MARKS.map((mark) => (
        <Mark key={mark.transform} mark={mark} />
      ))}
    </svg>
  );
}

const SCENE = STRING_LIGHTS_SCENE;
const MIDDLE = { x: SCENE.side / 2, y: SCENE.side / 2 };
const [CLAUDE_MARK, FRAPP_MARK] = lightsMarks({
  side: SCENE.side,
  claude: MIDDLE,
  frapp: MIDDLE,
});

/**
 * What the two say to each other, under their lights. With the room it is one
 * scene as wide and as tall as its page: the lights run from side to side, and
 * `children` stand between the two apps. In a narrow page they go under the
 * picture (`StringLights`).
 */
export function StringLightsScene({
  lit,
  children,
}: StringLightsProps & { children: ReactNode }) {
  const id = useId();
  const drawn = useMemo(
    () => ({
      sky: drawArt(SCENE.sky, `${id}sky`, false),
      string: drawArt(SCENE.strand.string, `${id}string`, false),
      lights: drawLights(SCENE.strand.lights, id),
      claude: drawArt(SCENE.claude, `${id}claude`, false),
      frapp: drawArt(SCENE.frapp, `${id}frapp`, false),
    }),
    [id],
  );
  return (
    <div className="fr:relative fr:flex fr:shrink-0 fr:flex-col fr:gap-4 fr:@two-up:max-h-lights-night-tall fr:@two-up:min-h-lights-night fr:@two-up:grow fr:@two-up:gap-0 fr:@two-up:overflow-hidden fr:@two-up:rounded-pane">
      <div className="fr:@two-up:hidden">
        <StringLights lit={lit} />
      </div>
      <svg
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="fr:absolute fr:hidden fr:size-full fr:@two-up:block"
      >
        <Drawing art={drawn.sky} />
      </svg>
      <svg
        viewBox={`0 0 ${SCENE.strand.width} ${SCENE.strand.height}`}
        fill="none"
        aria-hidden="true"
        focusable="false"
        data-lit={lit || undefined}
        className="fr:relative fr:hidden fr:h-auto fr:w-full fr:shrink-0 fr:overflow-visible fr:@two-up:block"
      >
        <Drawing art={drawn.string} />
        <Lights art={drawn.lights} lit={lit} />
      </svg>
      <div className="fr:relative fr:@two-up:flex fr:@two-up:grow fr:@two-up:items-center fr:@two-up:py-6">
        <Tile art={drawn.claude} mark={CLAUDE_MARK} />
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-4 fr:@two-up:w-lights-talk">
          {children}
        </div>
        <Tile art={drawn.frapp} mark={FRAPP_MARK} />
      </div>
    </div>
  );
}

/** An app's tile in the middle of the room at its side. */
function Tile({ art, mark }: { art: DrawnArt; mark: AppMark }) {
  return (
    <div className="fr:hidden fr:min-w-lights-side fr:flex-1 fr:justify-center fr:@two-up:flex">
      <svg
        viewBox={`0 0 ${SCENE.side} ${SCENE.side}`}
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="fr:size-lights-tile fr:overflow-visible"
      >
        <Drawing art={art} />
        <Mark mark={mark} />
      </svg>
    </div>
  );
}

const Mark = ({ mark: { transform, d, fill } }: { mark: AppMark }) => (
  <path transform={transform} fill={fill} fillRule="evenodd" d={d} />
);

const drawLights = (lights: typeof LIGHTS.lights, id: string) =>
  lights.map((light, index) => drawArt(light, `${id}light${index}`, false));

/** Each light over its bulb, coming on one after another. */
function Lights({ art, lit }: { art: readonly DrawnArt[]; lit: boolean }) {
  const glow = lit ? 1 : 0;
  return art.map((light, index) => (
    <g
      key={index}
      className="fr:transition-opacity fr:duration-context fr:motion-reduce:transition-none"
      style={{
        opacity: glow,
        transitionDelay: `${index * timing.doorLightBeat}ms`,
      }}
    >
      <Drawing art={light} />
    </g>
  ));
}
