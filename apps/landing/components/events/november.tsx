import { YOU } from "../building/people";
import { LitOnceSeen } from "../building/room";
import { SHIRTS } from "../building/shirts";
import { Standing } from "../building/standing";
import { DayView } from "./day-view";
import { WINDOWS, type Day } from "./november-days";
import { NovemberWindows } from "./november-windows";
import styles from "./november.module.css";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const TRIM = "#efe2cf";
const LIGHT = "#ffcf80";

/** The front doors, with a big window on each side of them. */
function GroundFloor() {
  return (
    <svg className={styles.doors} viewBox="0 0 560 206" aria-hidden="true">
      <path d="M0 0h560v12H0Z" fill={TRIM} />
      <path d="M0 12h560v5H0Z" opacity=".25" />
      {[34, 404].map((x) => (
        <g key={x} transform={`translate(${x} 34)`}>
          <path d="M0 0h122v112H0Z" fill={TRIM} />
          <path d="M7 7h108v98H7Z" fill={LIGHT} />
          <path d="M7 70h108v35H7Z" fill="#e9a75c" opacity=".55" />
          <path d="M59 7h4v98h-4ZM7 38h108v4H7Z" fill={TRIM} />
          <path d="M-6 112h134v9H-6Z" fill={TRIM} />
        </g>
      ))}
      <path d="M206 26h148v162H206Z" fill={TRIM} />
      <path d="M214 34h132v30H214Z" fill={LIGHT} />
      <path d="M214 70h132v118H214Z" fill="#8a3b2a" />
      <path d="M221 76h55v112h-55ZM284 76h55v112h-55Z" fill="#a84c37" />
      <path d="M228 84h41v46h-41ZM291 84h41v46h-41Z" fill={LIGHT} />
      <circle cx="270" cy="146" r="3.6" fill="#f4cb63" />
      <circle cx="290" cy="146" r="3.6" fill="#f4cb63" />
      <path d="M182 186h196v10H182Z" fill="#b3a4bf" />
      <path d="M168 196h224v10H168Z" fill="#94849f" />
      <path d="M182 186h196v3H182ZM168 196h224v3H168Z" fill={TRIM} />
      <path d="M181 50h13v26h-13ZM366 50h13v26h-13Z" fill="#ffe3a6" />
      <path d="M179 46h17v5h-17ZM364 46h17v5h-17Z" fill="#1d3a48" />
    </svg>
  );
}

const WALKING_UP = [
  { who: "NL", x: 44, y: 128, scale: 0.5, trousers: "#3d3556" },
  { who: "OB", x: 104, y: 128, scale: 0.53, trousers: "#2c3a55" },
  { who: YOU, x: 226, y: 133, scale: 0.53, trousers: "#3d2b4d" },
];

function WalkingUp() {
  return (
    <svg className={styles.people} viewBox="0 0 280 140" aria-hidden="true">
      {WALKING_UP.map(({ who, x, y, scale, trousers }) => (
        <g key={who} transform={`translate(${x} ${y})`}>
          <ellipse cy="1" rx="24" ry="4.5" opacity=".3" />
          <g transform={`scale(${scale})`}>
            <Standing who={who} shirt={SHIRTS[who]} trousers={trousers} />
          </g>
        </g>
      ))}
    </svg>
  );
}

/** A day with something on, as the calendar would say it. */
function dayName({ date, event, when }: Day): string {
  const month = when === "december" ? "December" : "November";
  return `${when === "today" ? "Today, " : ""}${month} ${date}, ${event}`;
}

/**
 * November as a building, a window to a day, with whatever is on that day going
 * on inside. The lights come on one day after another once it has been seen,
 * and looking into a lit window says what is on.
 */
export function November({ className }: { className?: string }) {
  return (
    <LitOnceSeen className={className}>
      <div className={styles.building}>
        <span className={styles.month} id="november">
          November
        </span>
        <ol className={styles.weekdays} aria-hidden="true">
          {WEEKDAYS.map((day, i) => (
            <li key={i}>{day}</li>
          ))}
        </ol>
        <NovemberWindows className={styles.windows} aria-labelledby="november">
          {WINDOWS.map((day, i) => {
            const { view, week, date, event, when } = day;
            const Window = event ? "label" : "div";
            return (
              <Window
                key={i}
                className={styles.window}
                data-when={when}
                data-on={event ? "" : undefined}
                style={{ "--order": i } as React.CSSProperties}
                aria-hidden={event ? undefined : true}
              >
                {event ? (
                  <input
                    className="sr-only"
                    type="radio"
                    name="november"
                    aria-label={dayName(day)}
                  />
                ) : null}
                <DayView view={view} week={week} />
                <b aria-hidden="true">{date}</b>
                {event ? <span aria-hidden="true">{event}</span> : null}
              </Window>
            );
          })}
        </NovemberWindows>
        <GroundFloor />
        <WalkingUp />
      </div>
    </LitOnceSeen>
  );
}
