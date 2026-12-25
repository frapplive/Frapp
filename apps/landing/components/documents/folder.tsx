/** The colours the folders come in. */
export const MANILA = ["#f0cf86", "#e8bf6c", "#f4dca6"] as const;

/** A manila folder, drawn from the top left corner of its front, with some paper in it. */
export function Folder({
  width,
  height,
  colour,
  tab,
  label = [],
}: {
  width: number;
  height: number;
  colour: string;
  /** How far across its tab starts, and how wide it is, as shares of the folder. */
  tab: readonly [across: number, width: number];
  /** What's written on it, line by line. */
  label?: readonly string[];
}) {
  const rise = height * 0.13;
  return (
    <>
      <path
        d={`M${width * tab[0]} 2l${rise / 2} ${-rise}h${width * tab[1]}l${rise / 2} ${rise}Z`}
        fill={colour}
      />
      <path
        d={`M4-1h${width - 8}v${height / 2}h${8 - width}Z`}
        fill="#fbf7ee"
      />
      <path
        d={`M0 4q0-4 4-4h${width - 8}q4 0 4 4v${height - 8}q0 4-4 4H4q-4 0-4-4Z`}
        fill={colour}
      />
      <path
        d={`M0 ${height - 9}v5q0 4 4 4h${width - 8}q4 0 4-4v-5Z`}
        fill={`color-mix(in srgb, ${colour}, #7a5418 28%)`}
        opacity=".45"
      />
      {label.map((line, i) => (
        <text
          key={line}
          x={width / 2}
          y={height / 2 + 5.8 + (i - (label.length - 1) / 2) * 20.4}
          fill="#3a2708"
          fontSize="17"
          fontWeight="600"
          textAnchor="middle"
        >
          {line}
        </text>
      ))}
    </>
  );
}
