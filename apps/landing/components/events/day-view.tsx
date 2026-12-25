import type { EmptyRoom, View } from "./november-days";
import { SoccerBall } from "./soccer-ball";

/*
 * What is on the other side of each window, 80 wide and 64 tall. The same event
 * comes round every week, so `week` moves things about a little.
 */

const FRONT_ROW = ["#c0603f", "#7362cc", "#2f8ba0", "#4c9a68", "#b0487a"];
const SKINS = ["#f0c9a4", "#8a5a3c", "#d9a273", "#5e3b28", "#eab98d"];
const skin = (i: number) => SKINS[i % SKINS.length]!;

/** Somebody too far away for their initials, with their head at `x`, `y`. */
function Somebody({
  x,
  y,
  shirt,
  skin: face,
  size = 6,
}: {
  x: number;
  y: number;
  shirt: string;
  skin: string;
  size?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-1.5 3.4v-.9q0-1.4 1.5-1.4t1.5 1.4v.9Z" fill={shirt} />
      <circle r="1" fill={face} />
    </g>
  );
}

const Floor = ({ y }: { y: number }) => (
  <path d={`M0 ${y}h80V64H0Z`} fill="#1a1020" opacity=".5" />
);

/** Somebody talking at a stand, and the backs of the front row. */
function Meeting({ week }: { week: number }) {
  return (
    <>
      <Floor y={46} />
      <Somebody x={40} y={16} shirt="#f4e6cf" skin={skin(week)} size={5.6} />
      <path d="M29 29h22l-3 19H32Z" fill="#7a4a2a" />
      <path d="M27 27h26v4H27Z" fill="#a56a3e" />
      {[9, 25, 40, 55, 71].map((x, i) => (
        <Somebody
          key={x}
          x={x}
          y={50}
          shirt={FRONT_ROW[(i + week) % FRONT_ROW.length]!}
          skin={skin(i * 2 + week)}
          size={6.2}
        />
      ))}
    </>
  );
}

function Exec({ week }: { week: number }) {
  return (
    <>
      <Floor y={50} />
      <path d="M40 0v8" stroke="#1b1524" strokeWidth="1.6" />
      <path d="M31 14q1-7 9-7t9 7Z" fill="#f4cb63" />
      <Somebody x={18} y={27} shirt="#b84d80" skin={skin(week + 1)} />
      <Somebody x={40} y={24} shirt="#2f8ba0" skin={skin(week)} />
      <Somebody x={62} y={27} shirt="#c99a2e" skin={skin(week + 3)} />
      <ellipse cx="40" cy="48" rx="36" ry="7" fill="#a56a3e" />
      <path d="M4 48v5q4 8 36 8t36-8v-5q-4 7-36 7T4 48Z" fill="#7a4a2a" />
      <path d="M24 46h9v4h-9ZM48 45h10v4H48Z" fill="#fbf5ea" />
    </>
  );
}

/** Where the ball is each week. */
const SHOTS = ["28 45", "52 40", "40 46", "24 34"];

function Soccer({ week }: { week: number }) {
  return (
    <>
      <path d="M0 44h80v20H0Z" fill="#2f6f58" />
      <path d="M0 44h80v3H0Z" fill="#4a9a78" />
      <path
        d="M12 44V14h56v30"
        fill="none"
        stroke="#fbf7ef"
        strokeWidth="2.6"
      />
      <path
        d="M20 15v28M28 15v28M36 15v28M44 15v28M52 15v28M60 15v28M13 22h54M13 30h54M13 38h54"
        stroke="#fbf7ef"
        strokeOpacity=".34"
      />
      <g transform={`translate(${SHOTS[week]}) scale(.69)`}>
        <SoccerBall />
      </g>
    </>
  );
}

const BOOKS = [
  { width: 30, cover: "#c0603f" },
  { width: 26, cover: "#f0e3cd" },
  { width: 29, cover: "#7362cc" },
  { width: 22, cover: "#4c9a68" },
];

/** A desk with a lamp, a mug and a pile of books. */
function Study({ week }: { week: number }) {
  return (
    <>
      <Floor y={52} />
      <path d="M54 22 78 52H30Z" fill="#ffe7a0" opacity=".4" />
      <path d="M0 50h80v5H0Z" fill="#a56a3e" />
      <path
        d="M66 50V33L55 18"
        fill="none"
        stroke="#1b1524"
        strokeWidth="2.4"
      />
      <path d="M45 24q1-10 12-9l5 8Z" fill="#f4cb63" />
      <path d="M60 47h12v3H60Z" fill="#1b1524" />
      {BOOKS.slice(0, 2 + (week % 3)).map(({ width, cover }, i) => (
        <rect
          key={cover}
          x={8 + (i % 2) * 2}
          y={+(44 - i * 6.4).toFixed(1)}
          width={width}
          height="6"
          rx="1"
          fill={cover}
        />
      ))}
      <path d="M44 50v-8h8v8Z" fill="#fbf5ea" />
      <path
        d="M52 44q4 0 3 3t-3 2"
        fill="none"
        stroke="#fbf5ea"
        strokeWidth="1.5"
      />
    </>
  );
}

/** A birthday cake. After the first one, somebody found balloons. */
function Cake({ week }: { week: number }) {
  return (
    <>
      <Floor y={52} />
      {week > 0 ? (
        <>
          <path
            d="M10 0q0 9 5 12M66 0q0 9-4 13"
            fill="none"
            stroke="#fff"
            strokeOpacity=".5"
          />
          <ellipse cx="14" cy="17" rx="7" ry="9" fill="#e0607a" />
          <ellipse cx="64" cy="18" rx="7" ry="9" fill="#5cc8f0" />
        </>
      ) : null}
      <ellipse cx="40" cy="53" rx="26" ry="4" fill="#cfc6d8" />
      <path d="M20 34h40v18H20Z" fill="#f58fc0" />
      <path
        d="M20 34h40v6q-5 6-10 0-5 6-10 0-5 6-10 0-5 6-10 0Z"
        fill="#fff6ea"
      />
      <path d="M20 46h40v2H20Z" fill="#c85f93" />
      {[30, 40, 50].map((x) => (
        <g key={x}>
          <path d={`M${x - 1.3} 25h2.6v9h-2.6Z`} fill="#7362cc" />
          <path d={`M${x} 17q4 5 0 8-4-3 0-8Z`} fill="#ffd76a" />
        </g>
      ))}
    </>
  );
}

const SUDS = [
  [14, 34, 5],
  [20, 30, 4],
  [27, 26, 5],
  [36, 19, 4.6],
  [44, 17, 5.4],
  [52, 18, 4],
  [60, 26, 4.6],
  [66, 33, 4],
  [8, 20, 2.6],
  [70, 14, 3.2],
  [18, 14, 2.2],
] as const;

function CarWash() {
  return (
    <>
      <path d="M0 48h80v16H0Z" fill="#33402a" />
      <path
        d="M10 50V38q0-4 5-5l8-2 7-10q2-3 6-3h14q4 0 6 3l7 10 6 2q4 1 4 5v12Z"
        fill="#d8573f"
      />
      <path
        d="M29 31l5-8q1-1 3-1h5v9ZM46 22h6q2 0 3 1l5 8H46Z"
        fill="#cfeaf0"
      />
      {[24, 59].map((x) => (
        <g key={x}>
          <circle cx={x} cy="50" r="7" fill="#17121f" />
          <circle cx={x} cy="50" r="2.8" fill="#cfc6d8" />
        </g>
      ))}
      {SUDS.map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} fill="#fff" fillOpacity=".86" />
      ))}
    </>
  );
}

function BloodDrive() {
  return (
    <>
      <path d="M0 0h80v64H0Z" fill="#f3e6d2" />
      <path d="M0 50h80v14H0Z" fill="#d9c4a6" />
      <path
        d="M40 6c10 14 17 21 17 31a17 17 0 0 1-34 0C23 27 30 20 40 6Z"
        fill="#c8392f"
      />
      <path d="M36.5 28h7v7h7v7h-7v7h-7v-7h-7v-7h7Z" fill="#fff" />
    </>
  );
}

const PINES = [
  { at: "13 14", scale: 1.15, fill: "#1f4a35" },
  { at: "32 10", scale: 0.7, fill: "#2c6044" },
];

function Trail() {
  return (
    <>
      <path d="M0 0h80v64H0Z" fill="#8fbf9a" />
      <circle cx="62" cy="13" r="8" fill="#ffe08a" />
      <path d="M0 34q20-12 42-6t38-4v40H0Z" fill="#3f7a48" />
      <path d="M34 64q-2-12 8-18t6-15l5-1q4 10-5 18t-3 16Z" fill="#e8cf9c" />
      {PINES.map(({ at, scale, fill }) => (
        <g key={at} transform={`translate(${at}) scale(${scale})`}>
          <path d="M0 0l-8 14h4l-7 13h22l-7-13h4Z" fill={fill} />
          <path d="M-1.6 27h3.2v7h-3.2Z" fill="#4a2f1c" />
        </g>
      ))}
      <path d="M61 34h4v26h-4Z" fill="#6b4022" />
      <path d="M50 32h20l6 5.5-6 5.5H50Z" fill="#a56a3e" />
      <path d="M54 37.5h13" stroke="#fbf5ea" strokeWidth="2" />
    </>
  );
}

function Turkey() {
  return (
    <>
      <path d="M0 46h80v18H0Z" fill="#fbf0dc" />
      <path d="M0 46h80v4H0Z" fill="#e2cfae" />
      <ellipse cx="40" cy="46" rx="31" ry="5" fill="#cfc6d8" />
      <path d="M14 44c0-15 11-24 26-24s26 9 26 24Z" fill="#b5652a" />
      <path
        d="M20 40c2-10 9-15 18-16"
        fill="none"
        stroke="#e0a05c"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M56 33q9-11 15-9 3 1 2 4 3 1 2 4-2 4-14 8Z" fill="#9a4f1e" />
      <circle cx="73" cy="25" r="2.6" fill="#fbf5ea" />
      <path
        d="M13 45l6-4 5 4 6-3 5 3"
        fill="none"
        stroke="#6fae5a"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  );
}

const DANCERS = [
  { x: 14, shirt: "#1b1524", skin: 1 },
  { x: 28, shirt: "#7362cc", skin: 0 },
  { x: 56, shirt: "#c0603f", skin: 2 },
  { x: 68, shirt: "#1b1524", skin: 4 },
];

function Formal() {
  return (
    <>
      <Floor y={54} />
      <path
        d="M40 24 4 64h22ZM40 24l36 40H54ZM40 24 33 64h14Z"
        fill="#fff"
        opacity=".17"
      />
      <path d="M40 0v10" stroke="#1b1524" strokeWidth="1.6" />
      <circle cx="40" cy="24" r="14" fill="#e9dff5" />
      <path
        d="M27 19h26M26 25h28M28 31h24M40 10v28M33 12q-5 12 0 24M47 12q5 12 0 24"
        fill="none"
        stroke="#a993c9"
        strokeWidth="1.3"
      />
      <path d="M34 15l5-1-1 5-5 1Z" fill="#fff" />
      {DANCERS.map((dancer) => (
        <Somebody
          key={dancer.x}
          x={dancer.x}
          y={44}
          shirt={dancer.shirt}
          skin={skin(dancer.skin)}
          size={5.5}
        />
      ))}
    </>
  );
}

const Blinds = () => (
  <path
    d="M0 4h80M0 10h80M0 16h80M0 22h80M0 28h80M0 34h80M0 40h80"
    stroke="#33284f"
    strokeWidth="3"
  />
);

const EMPTY_ROOMS: Record<EmptyRoom, React.ReactNode> = {
  bare: null,
  blinds: <Blinds />,
  curtains: (
    <>
      <path d="M0 0h30q-3 34-20 64H0ZM80 0H50q3 34 20 64h10Z" fill="#33284f" />
      <path
        d="M10 0q0 40-4 64M20 0q-1 36-9 64M70 0q0 40 4 64M60 0q1 36 9 64"
        fill="none"
        stroke="#271e40"
        strokeWidth="1.6"
      />
    </>
  ),
  cat: (
    <>
      <Blinds />
      <path
        d="M29 64c-2-14 3-20 9-23l-2-10 7 5h7l6-5-1 11c8 5 10 13 8 22Z"
        fill="#120d20"
      />
      <circle cx="42" cy="43" r="1.7" fill="#f4cb63" />
      <circle cx="50" cy="43" r="1.7" fill="#f4cb63" />
      <path
        d="M62 62q12-1 9-15"
        fill="none"
        stroke="#120d20"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </>
  ),
  plant: (
    <>
      <path d="M50 64h18l-3-14H53Z" fill="#4a3a6c" />
      <path
        d="M59 50q-14-6-13-20 12 4 13 20 0-16 12-22 3 14-12 22"
        fill="#2c4a45"
      />
    </>
  ),
};

type Room = {
  /** In the colour the app gives that kind of event. */
  wall?: string;
  Inside: React.ComponentType<{ week: number }>;
};

const ROOMS: Record<Exclude<View, EmptyRoom>, Room> = {
  meeting: { wall: "#3f78b0", Inside: Meeting },
  exec: { wall: "#34659a", Inside: Exec },
  soccer: { wall: "#b8543f", Inside: Soccer },
  study: { wall: "#1f7f74", Inside: Study },
  cake: { wall: "#a8792a", Inside: Cake },
  carWash: { wall: "#6f8a2c", Inside: CarWash },
  bloodDrive: { Inside: BloodDrive },
  trail: { Inside: Trail },
  turkey: { wall: "#a8456f", Inside: Turkey },
  formal: { wall: "#a8456f", Inside: Formal },
};

const isEmpty = (view: View): view is EmptyRoom => view in EMPTY_ROOMS;

/** One window. The stylesheet paints the wall (`--wall`) and the light on it. */
export function DayView({ view, week }: { view: View; week: number }) {
  if (isEmpty(view))
    return (
      <svg viewBox="0 0 80 64" aria-hidden="true">
        {EMPTY_ROOMS[view]}
      </svg>
    );
  const { wall, Inside } = ROOMS[view];
  return (
    <svg
      viewBox="0 0 80 64"
      style={{ "--wall": wall } as React.CSSProperties}
      aria-hidden="true"
    >
      <Inside week={week} />
    </svg>
  );
}
