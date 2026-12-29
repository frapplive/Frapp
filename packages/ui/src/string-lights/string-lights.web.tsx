"use client";

import { drawArt } from "@repo/theme/drawing";
import { STRING_LIGHTS } from "@repo/theme/string-lights";
import { timing } from "@repo/theme/tokens";
import { useId, useMemo } from "react";
import { Drawing } from "../drawing/drawing.web";
import { lightsMarks, type StringLightsProps } from "./string-lights.model";

const LIGHTS = STRING_LIGHTS.wide;
const MARKS = lightsMarks(LIGHTS);

/** Claude and Frapp under one string of lights, as wide as its box. */
export function StringLights({ lit }: StringLightsProps) {
  const id = useId();
  const drawn = useMemo(
    () => ({
      night: drawArt(LIGHTS.night, `${id}night`, false),
      lights: LIGHTS.lights.map((light, index) =>
        drawArt(light, `${id}light${index}`, false),
      ),
      tiles: drawArt(LIGHTS.tiles, `${id}tiles`, false),
    }),
    [id],
  );
  const glow = lit ? 1 : 0;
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
      {drawn.lights.map((art, index) => (
        <g
          key={index}
          className="fr:transition-opacity fr:duration-context fr:motion-reduce:transition-none"
          style={{
            opacity: glow,
            transitionDelay: `${index * timing.doorLightBeat}ms`,
          }}
        >
          <Drawing art={art} />
        </g>
      ))}
      <Drawing art={drawn.tiles} />
      {MARKS.map(({ transform, d, fill }) => (
        <path
          key={transform}
          transform={transform}
          fill={fill}
          fillRule="evenodd"
          d={d}
        />
      ))}
    </svg>
  );
}
