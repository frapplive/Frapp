import { mix, tenths } from "../building/numbers";
import type { Street } from "./streets";

/** What the windows and the trim are measured for: a house this wide. */
const USUAL_WIDTH = 54;
const WINDOW = { width: 9, height: 13, first: 12, apart: 24 };
/** How far a house goes on below the street, behind what is in front of it. */
const CELLAR = 60;

/** Everything of one kind on a street in one path, so a town stays a few shapes. */
function build(
  { bank, edge, houses, length = Infinity }: Street,
  reach: number,
  first: number,
) {
  const end = Math.min(length, reach - Math.abs(edge));
  const walls = ["", "", ""];
  let [flatRoofs, gables, chimneys, lit, dark] = ["", "", "", "", ""];
  // Only what is small and far away needs more than whole numbers.
  const round = houses[0]![0] < USUAL_WIDTH / 2 ? tenths : Math.round;
  const at = (x: number, y: number) => `M${round(x)} ${round(y)}`;
  const box = (x: number, y: number, width: number, height: number) =>
    `${at(x, y)}h${round(width)}v${round(height)}h${-round(width)}Z`;
  let along = 0;
  for (let i = first; along < end; i++) {
    const [width, height, brick, roof, windows, chimney] =
      houses[i % houses.length]!;
    const x = bank === "left" ? edge - along - width : edge + along;
    const size = width / USUAL_WIDTH;
    if (roof === "flat") {
      walls[brick] += box(x, -height, width, height + CELLAR);
      flatRoofs += box(x - 1.5 * size, -height, width + 3 * size, 5 * size);
    } else {
      const half = tenths(width / 2);
      const peak = tenths(width * 0.34);
      walls[brick] +=
        `${at(x, -height)}l${half}-${peak} ${half} ${peak}V${CELLAR}h${-width}Z`;
      gables += `${at(x, -height)}l${half}-${peak} ${half} ${peak}`;
    }
    if (chimney)
      chimneys += box(
        x + width * (chimney === "left" ? 0.2 : 0.72),
        -height - width * 0.36,
        7 * size,
        width * 0.36,
      );
    windows.split(" ").forEach((floor, down) => {
      const apart = width / floor.length;
      [...floor].forEach((light, across) => {
        const pane = box(
          x + apart * (across + 0.5) - (WINDOW.width / 2) * size,
          -height + (WINDOW.first + down * WINDOW.apart) * size,
          WINDOW.width * size,
          WINDOW.height * size,
        );
        if (light === "w") lit += pane;
        else dark += pane;
      });
    });
    along += width;
  }
  return { walls, flatRoofs, gables, chimneys, lit, dark };
}

/** One street of brick row houses, from the river until they are `reach` from the middle of it. */
export function Houses({
  street,
  reach,
  first = 0,
}: {
  street: Street;
  reach: number;
  /** Which of its houses is the one by the river. */
  first?: number;
}) {
  const { paint, houses, ground } = street;
  const { walls, ...rest } = build(street, reach, first);
  const [usual] = houses[0]!;
  return (
    <g transform={`translate(0 ${ground})`}>
      {walls.map((d, i) => (
        <path key={i} d={d} fill={mix(paint, "#fff", 1.5 + 3 * i)} />
      ))}
      <path d={rest.flatRoofs} fill={mix(paint, "#fff", 17)} />
      <path
        d={rest.gables}
        fill="none"
        stroke={mix(paint, "#000", 26)}
        strokeWidth={tenths((4 * usual) / USUAL_WIDTH)}
      />
      <path d={rest.chimneys} fill={mix(paint, "#000", 16)} />
      <path d={rest.dark} opacity=".34" />
      <path d={rest.lit} fill="#ffd58a" />
    </g>
  );
}
