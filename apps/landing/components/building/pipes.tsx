import rooms from "./room.module.css";

export type Point = readonly [x: number, y: number];
export type Pipe = { path: string; ends: readonly Point[] };

/** Across from one end, up or down at `turn`, and across to the other end. */
export function stepped(
  [fromX, fromY]: Point,
  turn: number,
  [toX, toY]: Point,
  corner = 14,
): string {
  const down = Math.sign(toY - fromY);
  const bend = Math.min(corner, Math.abs(toY - fromY) / 2);
  if (bend < 1) return `M${fromX} ${fromY}H${toX}`;
  const before = turn - Math.sign(turn - fromX) * bend;
  const after = turn + Math.sign(toX - turn) * bend;
  return `M${fromX} ${fromY}H${before}Q${turn} ${fromY} ${turn} ${fromY + down * bend}V${toY - down * bend}Q${turn} ${toY} ${after} ${toY}H${toX}`;
}

const CORNER = 14;

/** From point to point in straight runs, with the corners rounded. */
export function rounded(points: readonly Point[]): string {
  return points
    .map(([x, y], i) => {
      const before = points[i - 1];
      const after = points[i + 1];
      if (!before) return `M${x} ${y}`;
      if (!after) return `L${x} ${y}`;
      const towards = ([toX, toY]: Point) =>
        `${x + Math.sign(toX - x) * CORNER} ${y + Math.sign(toY - y) * CORNER}`;
      return `L${towards(before)}Q${x} ${y} ${towards(after)}`;
    })
    .join("");
}

/** Gold pipes over a room, each drawing itself once the room is lit. */
export function PipeDrawing({
  pipes,
  ...svg
}: { pipes: readonly Pipe[] } & React.ComponentProps<"svg"> & {
    "data-pipes"?: string;
  }) {
  return (
    <svg {...svg} className={rooms.pipes} aria-hidden="true">
      {pipes.map((pipe, i) => (
        <g key={i}>
          <path className={rooms.drawn} d={pipe.path} pathLength={1} />
          {pipe.ends.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} />
          ))}
        </g>
      ))}
    </svg>
  );
}
