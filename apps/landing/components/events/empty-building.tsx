import styles from "./empty-building.module.css";

const FLOORS = 5;
const ACROSS = 7;
/** The one with a light on: the middle of the middle floor. */
const LIT = 17;

/** November's building at night before there is anything on, with a light in one window. */
export function EmptyBuilding() {
  return (
    <div className={styles.behind} aria-hidden="true">
      <svg viewBox="-90 0 610 340">
        <defs>
          <linearGradient id="empty-light" x2="0" y2="1">
            <stop stopColor="#ffe7a8" stopOpacity=".5" />
            <stop offset="1" stopColor="#ffe7a8" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="empty-glow">
            <stop stopColor="#ffd36e" stopOpacity=".5" />
            <stop offset="1" stopColor="#ffd36e" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M0 26h430v314H0Z" fill="#33294c" />
        <path d="M-10 8h450v24H-10Z" fill="#2a2140" />
        <path d="M-10 4h450v6H-10ZM0 32h430v4H0Z" fill="#6d6090" />
        {Array.from({ length: FLOORS * ACROSS }, (_, i) => {
          const lit = i === LIT;
          return (
            <g
              key={i}
              transform={`translate(${27 + (i % ACROSS) * 56} ${50 + Math.floor(i / ACROSS) * 43})`}
            >
              {lit ? (
                <circle cx="20" cy="15" r="64" fill="url(#empty-glow)" />
              ) : null}
              <path d="M-3-3h46v36H-3Z" fill={lit ? "#ffe9b8" : "#574a78"} />
              <path d="M0 0h40v30H0Z" fill={lit ? "#ffd36e" : "#1b1730"} />
              {lit ? (
                <path d="M0 0h40v30H0Z" fill="url(#empty-light)" />
              ) : (
                <path d="M6 30l14-30h7l-14 30Z" fill="#fff" opacity=".045" />
              )}
            </g>
          );
        })}
        <path d="M-44 340v-56h7v56ZM468 340v-60h7v60Z" fill="#1a1626" />
        <circle cx="-40" cy="262" r="36" fill="#241d38" />
        <circle cx="471" cy="256" r="40" fill="#241d38" />
      </svg>
    </div>
  );
}
