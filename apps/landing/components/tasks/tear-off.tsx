import styles from "./more-time.module.css";

const RED = "#c8453a";
const PAPER = "#fbf7ee";
const RINGS = [60, 120, 180, 240, 300];

/** One day's page, with its corner turned up. */
function Page({
  date,
  day,
  className,
}: {
  date: number;
  day: string;
  className?: string;
}) {
  return (
    <svg
      className={`${styles.page} ${className ?? ""}`}
      viewBox="0 0 360 420"
      fontWeight="600"
      textAnchor="middle"
    >
      <path d="M4 0H356V384L330 416H4Z" fill={PAPER} />
      <path d="M356 384H330V416Z" fill="#d9cfbd" />
      <path d="M4 0H356V92H4Z" fill={RED} />
      <text x="180" y="62" fill="#fff" fontSize="38" letterSpacing="-.01em">
        November
      </text>
      <text
        x="180"
        y="296"
        fill="#221c18"
        fontSize="196"
        letterSpacing="-.04em"
      >
        {date}
      </text>
      <text x="180" y="362" fill="#5b4f45" fontSize="36">
        {day}
      </text>
    </svg>
  );
}

/** The calendar on the wall. The Friday the task was due comes off it once there's more time (`torn`), and Sunday is under it. */
export function TearOff({ torn }: { torn: boolean }) {
  return (
    <div
      className={styles.calendar}
      role="img"
      aria-label={torn ? "Sunday, November 22" : "Friday, November 20"}
      data-pipe="calendar"
    >
      <i className={styles.pages} />
      <Page date={22} day="Sunday" />
      <Page
        date={20}
        day="Friday"
        className={`${styles.friday} ${torn ? styles.torn : ""}`}
      />
      <svg className={styles.rings} viewBox="0 0 360 40">
        {RINGS.map((x) => (
          <g key={x}>
            <path
              d={`M${x}-14v34`}
              stroke="#d8d2e2"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <circle cx={x} cy="22" r="8" fill="#3a1f4e" />
          </g>
        ))}
      </svg>
    </div>
  );
}
