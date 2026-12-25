import styles from "./bowling-alley.module.css";

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** December 2026 starts on a Tuesday. */
const FIRST = 2;
const FORMAL = 5;
const BOWLING = 12;
const PURPLE = "#c39bff";
const GOLD = "#fdc554";

/** The month on a screen on the wall, with what's on under it. Bowling is there once it's created. */
export function December({
  width,
  height,
  hung,
}: {
  width: number;
  height: number;
  /** From the ceiling, on two rods. */
  hung: boolean;
}) {
  const across = (width - 24) / 7;
  const under = height - 56;
  const down = (under - 68) / 5;
  const place = (day: number) => {
    const cell = day - 1 + FIRST;
    return {
      x: 12 + across * ((cell % 7) + 0.5),
      y: 58 + down * (Math.floor(cell / 7) + 0.62),
    };
  };
  const formal = place(FORMAL);
  const bowling = place(BOWLING);
  return (
    <g fontWeight="500">
      {hung ? (
        <path
          d={`M${width * 0.26}-900V4M${width * 0.74}-900V4`}
          stroke="#2a1520"
          strokeWidth="8"
        />
      ) : null}
      <rect
        x="-9"
        y="-9"
        width={width + 18}
        height={height + 18}
        rx="12"
        fill="#17121f"
      />
      <rect width={width} height={height} rx="5" fill="#141317" />
      <text x="18" y="30" fill="#fff" fontSize="20" fontWeight="600">
        December
      </text>
      <g textAnchor="middle" fill="#a7a3b3" fontSize="12.5">
        {[..."SMTWTFS"].map((day, i) => (
          <text key={i} x={12 + across * (i + 0.5)} y="51">
            {day}
          </text>
        ))}
      </g>
      <g textAnchor="middle" fill="#d9d6e2" fontSize="14">
        {DAYS.map((day) => (
          <text
            key={day}
            {...place(day)}
            className={day === BOWLING ? styles.before : undefined}
          >
            {day}
          </text>
        ))}
        <circle
          cx={formal.x + across / 3}
          cy={formal.y - 5}
          r="3.2"
          fill={PURPLE}
        />
        <g className={styles.created}>
          <circle cx={bowling.x} cy={bowling.y - 5} r={down / 2} fill={GOLD} />
          <text {...bowling} fill="#2b1d00" fontWeight="700">
            {BOWLING}
          </text>
        </g>
      </g>
      <path
        d={`M16 ${under - 1}H${width - 16}`}
        stroke="#34313d"
        strokeWidth="1.5"
      />
      <Row at={under + 20} width={width} colour={PURPLE} day="Sat, Dec 5">
        Formal
      </Row>
      <g className={styles.created}>
        <Row at={under + 44} width={width} colour={GOLD} day="Sat, Dec 12">
          Bowling
        </Row>
      </g>
    </g>
  );
}

function Row({
  at,
  width,
  colour,
  day,
  children,
}: {
  at: number;
  width: number;
  colour: string;
  day: string;
  children: string;
}) {
  return (
    <g fontSize="13">
      <rect x="18" y={at - 12} width="4" height="15" rx="2" fill={colour} />
      <text x="30" y={at} fill="#fff" fontWeight="600">
        {children}
      </text>
      <text x={width - 18} y={at} fill="#a7a3b3" textAnchor="end">
        {day}
      </text>
    </g>
  );
}
