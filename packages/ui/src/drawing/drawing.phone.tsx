import type { DrawnArt, DrawnShape } from "@repo/theme/drawing";
import {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

/** One layer of a picture (`drawArt`), inside a caller's `<Svg>`. */
export function Drawing({ art }: { art: DrawnArt }) {
  return (
    <>
      <Defs>
        {art.gradients.map((gradient) => {
          const stops = gradient.stops.map((stop, index) => (
            <Stop
              key={index}
              offset={String(index)}
              stopColor={stop.color}
              stopOpacity={stop.opacity}
            />
          ));
          return gradient.kind === "fade" ? (
            <LinearGradient
              key={gradient.id}
              id={gradient.id}
              x1="0"
              y1="0"
              x2={String(gradient.x2)}
              y2={String(gradient.y2)}
            >
              {stops}
            </LinearGradient>
          ) : (
            <RadialGradient key={gradient.id} id={gradient.id}>
              {stops}
            </RadialGradient>
          );
        })}
      </Defs>
      <Shapes shapes={art.shapes} />
    </>
  );
}

const SHAPE = {
  path: Path,
  rect: Rect,
  circle: Circle,
  ellipse: Ellipse,
  g: G,
} as const;

function Shapes({ shapes }: { shapes: readonly DrawnShape[] }) {
  return shapes.map(({ shape, attributes, children }, index) => {
    const Shape = SHAPE[shape];
    return (
      <Shape key={index} {...attributes}>
        {children.length > 0 ? <Shapes shapes={children} /> : null}
      </Shape>
    );
  });
}
