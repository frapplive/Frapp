import type { DrawnArt, DrawnShape } from "@repo/theme/drawing";
import { createElement, type ReactNode } from "react";

/** One layer of a picture (`drawArt`), inside a caller's `<svg>`. */
export function Drawing({ art }: { art: DrawnArt }) {
  return (
    <>
      <defs>
        {art.gradients.map((gradient) => {
          const stops = gradient.stops.map((stop, index) => (
            <stop
              key={index}
              offset={index}
              stopColor={stop.color}
              stopOpacity={stop.opacity}
            />
          ));
          return gradient.kind === "fade" ? (
            <linearGradient
              key={gradient.id}
              id={gradient.id}
              x1={0}
              y1={0}
              x2={gradient.x2}
              y2={gradient.y2}
            >
              {stops}
            </linearGradient>
          ) : (
            <radialGradient key={gradient.id} id={gradient.id}>
              {stops}
            </radialGradient>
          );
        })}
      </defs>
      {art.shapes.map(shape)}
    </>
  );
}

function shape(drawn: DrawnShape, key: number): ReactNode {
  return createElement(
    drawn.shape,
    { key, ...drawn.attributes },
    ...drawn.children.map(shape),
  );
}
