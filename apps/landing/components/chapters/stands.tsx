import { tenths } from "../building/numbers";
import { tintFor } from "../building/people";
import { CLOTHS, type TentName } from "../councils/chapters";
import {
  edgeAt,
  seatEverybody,
  stairsOf,
  type Plan,
  type SeatedFan,
} from "./seating";
import styles from "./stands.module.css";

/** The same stands for a laptop, a tablet and a phone. */
const PLANS = {
  wide: {
    width: 1680,
    chapters: [
      "Kappa Omega Rho",
      "Lambda Mu",
      "Delta Rho",
      "Gamma Sigma Rho",
      "Beta Theta Omega",
    ],
    rows: [
      [0.66, 74],
      [0.71, 40],
      [0.76, 8],
    ],
    top: 207,
    rise: 112,
    wall: 66,
    field: 104,
    yards: 190,
    signs: { first: 7, each: 3 },
    seed: 42390,
  },
  medium: {
    width: 1120,
    chapters: ["Lambda Mu", "Delta Rho", "Gamma Sigma Rho"],
    rows: [
      [0.66, 56],
      [0.71, 30],
      [0.76, 6],
    ],
    top: 199,
    rise: 112,
    wall: 62,
    field: 84,
    yards: 170,
    signs: { first: 5, each: 3 },
    seed: 1263,
  },
  narrow: {
    width: 400,
    chapters: ["Kappa Omega Rho", "Lambda Mu"],
    rows: [
      [0.49, 10],
      [0.525, 6],
      [0.56, 2],
    ],
    top: 141,
    rise: 80,
    wall: 46,
    field: 54,
    yards: 104,
    signs: { first: 3, each: 2 },
    seed: 15059,
  },
} as const satisfies Record<string, Plan>;

/** From the back row: how much of the night is on its people, and what its step is made of. */
const ROWS = [
  { night: "42%", step: "#12303f", edge: "#5d8691" },
  { night: "22%", step: "#173b4a", edge: "#7ea6ab" },
  { night: "4%", step: "#1b4654", edge: "#a9c9c6" },
];
/** The steps from one row down to the next. */
const STAIR = ["#1c4554", "#20505f", "#245b6a", "#296675"];

/** Drawn once, for everybody in the stands to use. */
const FAN = "night-game-fan";
const SIGN = "night-game-sign";

/** Somebody from the waist up, and the sign they hold over their head, with the arrow of an upvote on it. */
function OnePerson() {
  const body = "M-40 12V-38c0-24 16-36 35-37h10c19 1 35 13 35 37V12Z";
  return (
    <svg className={styles.once} aria-hidden="true">
      <defs>
        <g id={FAN}>
          <g transform="translate(3.5 4)" fill="#04101a" opacity=".4">
            <path d={body} />
            <circle cy="-116" r="31" />
          </g>
          <path className={styles.shirt} d={body} />
          <path className={styles.skin} d="M-9-92h18v20q-9 8-18 0Z" />
          <circle
            className={`${styles.skin} ${styles.outline}`}
            cy="-116"
            r="31"
            strokeWidth="2"
          />
        </g>
        <g id={SIGN}>
          <g className={styles.sleeves}>
            <path d="M-27-55-47-108M27-55 47-108" strokeWidth="21" />
            <path d="M-47-108-30-172M47-108 30-172" strokeWidth="17" />
          </g>
          <g className={styles.card}>
            <rect
              x="-32"
              y="-243"
              width="68"
              height="70"
              rx="6"
              fill="#04101a"
              opacity=".35"
            />
            <rect
              className={styles.paper}
              x="-34"
              y="-246"
              width="68"
              height="70"
              rx="6"
            />
            <path
              className={styles.arrow}
              d="M0-197v-29.5M-13.6-212.9 0-226.5l13.6 13.6"
            />
          </g>
          {[-30, 30].map((x) => (
            <circle
              key={x}
              className={`${styles.skin} ${styles.outline}`}
              cx={x}
              cy="-176"
              r="10"
              strokeWidth="1.8"
            />
          ))}
        </g>
      </defs>
    </svg>
  );
}

function Fan({
  fan: { who, chapter, x, y, sign },
  size,
}: {
  fan: SeatedFan;
  size: number;
}) {
  const { back, front } = tintFor(who);
  const colours = {
    "--shirt": CLOTHS[chapter].cloth,
    "--back": back,
    "--front": front,
  };
  return (
    <g
      transform={`translate(${x} ${y}) scale(${size})`}
      style={colours as React.CSSProperties}
    >
      <use href={`#${FAN}`} />
      <text y="-109.4">{who}</text>
      {sign ? (
        <use
          href={`#${SIGN}`}
          className={styles.sign}
          data-cheer={sign.cheer}
          style={
            {
              "--turn": sign.turn,
              "--tilt": `${sign.tilt}deg`,
            } as React.CSSProperties
          }
        />
      ) : null}
    </g>
  );
}

/** A band `tall` high along the edge of a row, `bend` higher at its sides than at `y` in the middle. */
function Band({
  width,
  y,
  bend,
  tall,
  fill,
}: {
  width: number;
  y: number;
  bend: number;
  tall: number;
  fill: string;
}) {
  const [middle, sides, pull] = [width / 2, tenths(y - bend), tenths(y + bend)];
  return (
    <path
      d={`M0 ${sides}Q${middle} ${pull} ${width} ${sides}v${tall}Q${middle} ${tenths(pull + tall)} 0 ${tenths(sides + tall)}Z`}
      fill={fill}
    />
  );
}

/** The stairs from a row down to the next one. */
function Stairs({ plan, row }: { plan: Plan; row: number }) {
  const half = tenths(52.5 * plan.rows.at(-1)![0]);
  return STAIR.map((fill, step) => (
    <path
      key={fill}
      d={stairsOf(plan)
        .map((x) => {
          const top = edgeAt(plan, row, x) + 7;
          const tall = (edgeAt(plan, row + 1, x) - top) / STAIR.length;
          return `M${tenths(x - half)} ${tenths(top + step * tall)}h${2 * half}v${tenths(tall - 3)}h${-2 * half}Z`;
        })
        .join("")}
      fill={fill}
    />
  ));
}

/** A chapter's banner, hung from the edge of the front row. */
function Banner({
  chapter,
  x,
  y,
  width,
  height,
  letters,
}: {
  chapter: TentName;
  x: number;
  y: number;
  width: number;
  height: number;
  letters: number;
}) {
  const cloth = { width: tenths(width), height };
  return (
    <g
      transform={`translate(${tenths(x)} ${y})`}
      style={{ "--shirt": CLOTHS[chapter].cloth } as React.CSSProperties}
    >
      <rect x="2" y="3" {...cloth} fill="#04101a" opacity=".35" />
      <rect {...cloth} className={styles.banner} />
      <rect {...cloth} height="5" opacity=".18" />
      <text
        x={tenths(width / 2)}
        y={tenths(height / 2 + letters * 0.35)}
        fontSize={tenths(letters)}
      >
        {chapter}
      </text>
    </g>
  );
}

function Banners({ plan, y }: { plan: Plan; y: number }) {
  const { width, chapters, wall } = plan;
  const block = width / chapters.length;
  const longest = Math.max(...chapters.map((name) => name.length));
  return chapters.map((chapter, i) => (
    <Banner
      key={chapter}
      chapter={chapter}
      x={(i + 0.08) * block}
      y={y}
      width={0.84 * block}
      height={wall - 22}
      letters={Math.min(27, (1.36 * block) / longest)}
    />
  ));
}

/** How much wider the field is where you stand than under the wall. */
const NEARER = 1.9;

/** The end of a football field, from the wall down. */
function Field({ plan, y }: { plan: Plan; y: number }) {
  const { width, field, yards } = plan;
  const count = Math.floor(width / yards / 2) + 2;
  const lines = Array.from({ length: 2 * count + 1 }, (_, i) => i - count);
  const at = (line: number, wider: number) =>
    tenths(width / 2 + line * yards * wider);
  const near = y + field;
  const chalk = 0.16 * field;
  return (
    <>
      <path d={`M0 ${y}h${width}v${field}H0Z`} fill="#2b6147" />
      <path
        d={lines
          .filter((line) => (line + count) % 2 === 0)
          .map(
            (line) =>
              `M${at(line, 1)} ${y}L${at(line, NEARER)} ${near}H${at(line + 1, NEARER)}L${at(line + 1, 1)} ${y}Z`,
          )
          .join("")}
        fill="#326d50"
      />
      <path
        d={`M0 ${tenths(y + chalk)}h${width}v${tenths(0.055 * field)}H0Z`}
        fill="#e4eee4"
      />
      <path
        d={lines
          .map(
            (line) =>
              `M${at(line, 1.18)} ${tenths(y + chalk)}L${at(line, NEARER)} ${near}`,
          )
          .join("")}
        stroke="#e4eee4"
        strokeWidth={tenths(0.05 * field)}
        opacity=".9"
      />
    </>
  );
}

function Drawing({ size }: { size: keyof typeof PLANS }) {
  const plan: Plan = PLANS[size];
  const { width, rows, top, rise, wall, field } = plan;
  const front = top + 2 * rise;
  const [backSize, backBend] = rows[0]!;
  const behind = { width, y: tenths(top - 74 * backSize), bend: backBend };
  return (
    <svg
      className={`${styles.stands} ${styles[size]}`}
      viewBox={`0 0 ${width} ${front + wall + field}`}
      aria-hidden="true"
    >
      <Band {...behind} tall={3 * rise} fill="#0e2636" />
      <Band {...behind} tall={7} fill="#4d7482" />
      {seatEverybody(plan).map((fans, row) => {
        const [personSize, bend] = rows[row]!;
        const { night, step, edge } = ROWS[row]!;
        const next = rows[row + 1];
        const y = top + row * rise;
        return (
          <g
            key={row}
            className={styles.row}
            style={{ "--night": night } as React.CSSProperties}
          >
            {fans.map((fan) => (
              <Fan key={fan.who} fan={fan} size={personSize} />
            ))}
            <Band
              width={width}
              y={y}
              bend={bend}
              tall={next ? rise + 4 + 2 * (bend - next[1]) : wall + 2 * bend}
              fill={step}
            />
            <Band width={width} y={y - 3} bend={bend} tall={10} fill={edge} />
            {next ? <Stairs plan={plan} row={row} /> : null}
          </g>
        );
      })}
      <Banners plan={plan} y={front + 9} />
      <Field plan={plan} y={front + wall} />
    </svg>
  );
}

/** Stands full of people from every chapter, each in their chapter's colour. */
export function Stands() {
  return (
    <>
      <OnePerson />
      <Drawing size="wide" />
      <Drawing size="medium" />
      <Drawing size="narrow" />
    </>
  );
}
