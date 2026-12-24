import rooms from "./room.module.css";

export type Point = readonly [x: number, y: number];
export type Pipe = { path: string; ends: readonly Point[] };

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
