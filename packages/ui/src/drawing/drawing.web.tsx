import { drawArt, type DrawnArt, type DrawnShape } from "@repo/theme/drawing";
import { PICTURE_SIZE, type PictureName, PICTURES } from "@repo/theme/pictures";
import { createElement, type ReactNode, useId, useMemo } from "react";

/** One of `PICTURES`, as large as its `className` says. */
export function Picture({
  name,
  className,
}: {
  name: PictureName;
  className?: string;
}) {
  const id = useId();
  const art = useMemo(() => drawArt(PICTURES[name], id, false), [name, id]);
  return (
    <svg
      viewBox={`0 0 ${PICTURE_SIZE} ${PICTURE_SIZE}`}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <Drawing art={art} />
    </svg>
  );
}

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
