import type { Initials } from "../building/chapter";
import { tintFor, YOU } from "../building/people";
import styles from "./chairs.module.css";

/** Everybody who came, from the front left. */
// prettier-ignore
const HERE: readonly Initials[] = [
  "CH", "MK", "SW", "TV", "DO", "NL", "LA", "AC", "JP", "BP", "EM", "KT",
  "RS", "HG", "PL", "WC", "FN", "YD", "PR", "GM", "OB", "XC", "QT",
];
/** The seats of the two who were excused. */
const EMPTY_SEATS = [5, 21];

type Row = { seats: number; y: number; apart: number; scale: number };

/** The backs of the chairs, with whoever is in each one. One of them is you. */
function Rows({
  className,
  width,
  height,
  rows,
  yours,
}: {
  className?: string;
  width: number;
  height: number;
  rows: Row[];
  /** Which seat, counted from the front left, is yours. */
  yours: number;
}) {
  const seats = rows.flatMap((row) =>
    Array.from({ length: row.seats }, (_, i) => ({
      x: Math.round(width / 2 + (i - (row.seats - 1) / 2) * row.apart),
      y: row.y,
      scale: row.scale,
    })),
  );
  const others = [...HERE];
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {seats.map((seat, i) => {
        const number = i + 1;
        const you = number === yours;
        const who = EMPTY_SEATS.includes(number)
          ? null
          : you
            ? YOU
            : others.shift()!;
        const { back, front } = tintFor(who ?? "CH");
        return (
          <g
            key={number}
            transform={`translate(${seat.x} ${seat.y}) scale(${seat.scale})`}
          >
            {who ? (
              <>
                <circle
                  cy="3"
                  r={you ? 33 : 27}
                  fill={back}
                  stroke={front}
                  strokeWidth={you ? 2.6 : 1.4}
                  strokeOpacity={you ? 1 : 0.5}
                />
                <text
                  y="9"
                  fill={front}
                  fontSize={you ? 17 : 15}
                  fontWeight="600"
                  textAnchor="middle"
                >
                  {who}
                </text>
              </>
            ) : null}
            <path d="M-39 96V44q0-16 16-16h46q16 0 16 16v52Z" fill="#4a4060" />
            <path
              d="M-39 50V44q0-16 16-16h46q16 0 16 16v6q0-14-16-14h-46q-16 0-16 14Z"
              fill="#6d6090"
            />
          </g>
        );
      })}
    </svg>
  );
}

/** 26 chairs facing the screen: two rows on a laptop, three on a phone. */
export function Chairs() {
  return (
    <div
      className={styles.chairs}
      role="img"
      aria-label="Rows of people in chairs facing the screen. One of them is you."
    >
      <Rows
        className={styles.wide}
        width={1320}
        height={236}
        yours={16}
        rows={[
          { seats: 12, y: 48, apart: 97, scale: 0.94 },
          { seats: 14, y: 140, apart: 92, scale: 1 },
        ]}
      />
      <Rows
        className={styles.narrow}
        width={560}
        height={312}
        yours={14}
        rows={[
          { seats: 8, y: 42, apart: 67, scale: 0.76 },
          { seats: 9, y: 140, apart: 61, scale: 0.76 },
          { seats: 9, y: 238, apart: 61, scale: 0.76 },
        ]}
      />
    </div>
  );
}
