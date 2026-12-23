import { useId } from "react";
import { PRICE, YEARLY_PRICE } from "../../lib/site";
import { Figure } from "../building/figure";
import { LitOnceSeen } from "../building/room";
import rooms from "../building/room.module.css";
import words from "../building/words.module.css";
import { WashField } from "../site/wash-field";
import { MONTHS, SUMMER } from "./school-months";
import styles from "./school-year.module.css";

/** What else is on a windowsill, standing at 40 with its middle at 0. */
const THINGS = {
  plant:
    "M-9 40l2-11H7l2 11ZM0 30q-13-4-12-17Q-1 16 0 27 1 14 12 11 11 25 0 30Z",
  lamp: "M-2 40V21h4v19ZM-11 21-6 8H6l5 13Z",
  books: "M-14 40V18h6v22ZM-7 40V14h5v26ZM-1 40V20h6v20ZM7 40 4 17l6-1 3 24Z",
  laptop: "M-15 40v-4h30v4ZM-11 35V19h22v16Z",
};
/** The people in a window by where each one stands, and what's beside them. */
type View = {
  people: number[];
  thing?: [keyof typeof THINGS, number];
  width?: number;
};

/** Who is up in each month's window. */
const VIEWS: readonly View[] = [
  { people: [20, 48, 76] },
  { people: [64], thing: ["laptop", 30] },
  { people: [30], thing: ["books", 68] },
  { people: [34, 64] },
  { people: [30, 70] },
  { people: [62], thing: ["lamp", 28] },
  { people: [28], thing: ["laptop", 66] },
  { people: [34, 66] },
  { people: [66], thing: ["books", 30] },
  { people: [40] },
  { people: [56] },
  { people: [30], thing: ["plant", 70] },
];

/** Who is up in the long window, in groups. A narrow screen shows the first ones that fit. */
const ALL_YEAR: readonly View[] = [
  { people: [14, 50, 120], thing: ["laptop", 84], width: 134 },
  { people: [14, 84], thing: ["plant", 50], width: 98 },
  { people: [14, 42, 104], thing: ["books", 74], width: 118 },
  { people: [14, 40, 94], thing: ["lamp", 68], width: 108 },
  { people: [14, 84], thing: ["laptop", 48], width: 98 },
  { people: [14, 86], thing: ["books", 48], width: 100 },
  { people: [14, 42], thing: ["plant", 76], width: 90 },
  { people: [14, 42], thing: ["laptop", 78], width: 95 },
];

function Seen({
  people,
  thing,
  width = 96,
  children,
}: View & { children?: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${width} 40`}
      preserveAspectRatio="xMidYMax"
      style={{ aspectRatio: `${width} / 40` }}
      aria-hidden="true"
    >
      {people.map((x) => (
        <Figure key={x} x={x} y={40} headY={14} scale={0.71} />
      ))}
      {thing ? (
        <path d={THINGS[thing[0]]} transform={`translate(${thing[1]})`} />
      ) : null}
      {children}
    </svg>
  );
}

/** A window: what it costs, over the people in it. */
function Pane({
  order,
  price,
  children,
}: {
  order: number;
  price: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={styles.pane}
      style={{ "--order": order } as React.CSSProperties}
    >
      <div className={styles.light}>
        <b>{price}</b>
        <div className={styles.people}>{children}</div>
      </div>
    </div>
  );
}

function Month({ name, order }: { name: string; order: number }) {
  const off = SUMMER.includes(name);
  const view = VIEWS[order]!;
  return (
    <li className={off ? styles.off : undefined}>
      <Pane
        order={order}
        price={
          <>
            {PRICE}
            {off ? <i> or off</i> : null}
          </>
        }
      >
        <Seen {...view}>
          {/* The lights are out and somebody is still in chat. */}
          {off ? (
            <path
              className={styles.phone}
              d={`M${view.people[0]! + 8} 24h7v11h-7Z`}
            />
          ) : null}
        </Seen>
      </Pane>
      <span>{name}</span>
    </li>
  );
}

function FrontDoor() {
  const id = useId();
  const glow = `${id}glow`;
  const gold = `${id}gold`;
  return (
    <svg className={styles.door} viewBox="0 0 420 196">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#ffd58a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd58a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9b440" />
          <stop offset="1" stopColor="#b97f1d" />
        </linearGradient>
      </defs>
      {[108, 312].map((x) => (
        <g key={x} transform={`translate(${x})`}>
          <circle cy="62" r="46" fill={`url(#${glow})`} />
          <path d="M-7 52H7l4 24h-22Z" fill="#ffe6ae" />
          <path d="M-9 46H9v7H-9ZM-12 76h24v5h-24Z" fill="#241d33" />
        </g>
      ))}
      <path d="M150 176 92 196h236l-58-20Z" fill="#ffcf80" opacity=".3" />
      <rect x="146" y="26" width="128" height="152" fill="#1c1726" />
      <path d="M153 33h54v145h-54ZM213 33h54v145h-54Z" fill={`url(#${gold})`} />
      <path
        d="M161 43h38v62h-38ZM221 43h38v62h-38Z"
        fill="#fff0c4"
        opacity=".85"
      />
      <path
        d="M161 119h38v48h-38ZM221 119h38v48h-38Z"
        fill="#7a4d0a"
        opacity=".22"
      />
      <path
        d="M201.500 106v20M218.500 106v20"
        stroke="#5a3a08"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path d="M128 10h164v15H128Z" fill="#8b7db0" />
      <path d="M128 10h164v4H128Z" fill="#a597cb" />
    </svg>
  );
}

/** The building at sunset: a window for each month on one floor, and one window for the whole year on the next. */
export function SchoolYear() {
  return (
    <section className={styles.outside} aria-labelledby="year-title">
      <WashField tone="sunset" />
      <div className={styles.inside}>
        <div className={rooms.heading}>
          <h2 id="year-title">
            Pay by the month, or pay {YEARLY_PRICE} for the whole year
          </h2>
          <p className={`${words.say} ${words.beside}`}>
            The year costs the same as ten months. If you pay by the month, you
            can take June and July off and pay nothing. You keep chat, and
            everything else is read only until August 1.
          </p>
        </div>
        <LitOnceSeen className={styles.building}>
          <div className={styles.roof} aria-hidden="true" />
          <div className={styles.floor}>
            <h3>By the month</h3>
            <ol>
              {MONTHS.map((name, order) => (
                <Month key={name} name={name} order={order} />
              ))}
            </ol>
          </div>
          <div className={`${styles.floor} ${styles.whole}`}>
            <h3>By the year</h3>
            <Pane
              order={MONTHS.length}
              price={`${YEARLY_PRICE} for all twelve months`}
            >
              {ALL_YEAR.map((view, group) => (
                <Seen key={group} {...view} />
              ))}
            </Pane>
          </div>
          <div className={styles.ground} aria-hidden="true">
            <div className={styles.hedge} />
            <div className={styles.hedge} />
            <FrontDoor />
          </div>
        </LitOnceSeen>
      </div>
      <div className={styles.grass} aria-hidden="true" />
    </section>
  );
}
