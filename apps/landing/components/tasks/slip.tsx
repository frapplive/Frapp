const TEXT = 16;
const LINE = TEXT * 1.24;
const HEIGHT = 2 * LINE + 22;

const BADGES = {
  done: { fill: "#2f8a57", sign: "M-6 0l4.5 4.5 8-9" },
  late: { fill: "#c0392b", sign: "M0-8v8l5 4" },
};
export type Badge = keyof typeof BADGES;

/** A yellow slip with a job on it, standing on the middle of its foot. */
export function Slip({
  job,
  turn,
  badge,
}: {
  job: readonly [string, string];
  turn: number;
  badge?: Badge;
}) {
  const width = Math.max(...job.map((line) => line.length)) * TEXT * 0.545 + 26;
  const corner = `translate(${-width / 2} ${-HEIGHT / 2})`;
  const { fill, sign } = badge ? BADGES[badge] : {};
  return (
    <g
      transform={`translate(0 ${-HEIGHT / 2}) rotate(${turn}) ${corner}`}
      fontSize={TEXT}
      fontWeight="600"
    >
      <rect y="3" width={width} height={HEIGHT} rx="4" opacity=".25" />
      <rect width={width} height={HEIGHT} rx="4" fill="#f7cf62" />
      {job.map((line, i) => (
        <text key={line} x="13" y={26 + i * LINE} fill="#2b1f05">
          {line}
        </text>
      ))}
      {badge ? (
        <g transform={`translate(${width - 3} 3)`}>
          <circle r="14" fill={fill} stroke="#f7f1e4" strokeWidth="2.5" />
          <path
            d={sign}
            fill="none"
            stroke="#fff"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </g>
  );
}
