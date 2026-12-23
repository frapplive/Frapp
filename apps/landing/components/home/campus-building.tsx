import { useId } from "react";
import styles from "./campus-building.module.css";
import type { RoomName } from "./rooms";

type Window = {
  room: RoomName;
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Where each room's window is, in the order their lights come on. The big
 * building and the little one in the nav are both drawn from this.
 */
export const WINDOWS: readonly Window[] = [
  { room: "channels", x: 300, y: 446, width: 268, height: 112 },
  { room: "meeting", x: 100, y: 92, width: 470, height: 120 },
  { room: "tasks", x: 100, y: 266, width: 330, height: 120 },
  { room: "answers", x: 630, y: 92, width: 270, height: 120 },
  { room: "access", x: 490, y: 266, width: 410, height: 120 },
  { room: "suggestions", x: 622, y: 446, width: 278, height: 112 },
];

const SHADOW = "#7a4216";
const OUTLINE = "#1c1726";
const TRIM = "#6d6090";

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Somebody's head and shoulders against the light, standing at `y`. */
function Figure({
  x,
  y,
  headY,
  scale = 1,
}: {
  x: number;
  y: number;
  headY: number;
  scale?: number;
}) {
  const s = (n: number) => +(n * scale).toFixed(1);
  return (
    <>
      <circle cx={x} cy={headY} r={s(12)} />
      <path
        d={`M${x - s(18)} ${y}v-${s(12)}q0-${s(15)} ${s(18)}-${s(15)}t${s(18)} ${s(15)}v${s(12)}Z`}
      />
    </>
  );
}

/** What you can make out through each window; the origin is its top left corner. */
const VIEWS: Record<RoomName, React.ReactNode> = {
  channels: (
    <>
      {[
        [30, 16, 74, "#fff"],
        [30, 37, 52, "#fff"],
        [160, 16, 56, "#6a56c0"],
        [160, 37, 82, "#6a56c0"],
      ].map(([x, y, width, fill]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width={width}
          height="15"
          rx="7.5"
          fill={String(fill)}
        />
      ))}
      {[56, 104, 164, 212].map((x) => (
        <Figure key={x} x={x} y={100} headY={64} scale={0.86} />
      ))}
      <rect x="18" y="76" width="232" height="40" rx="12" fill="#a4553a" />
    </>
  ),
  meeting: (
    <>
      <rect x="24" y="16" width="130" height="62" rx="2" fill="#6a56c0" />
      <path
        d="M38 34h70M38 48h92M38 62h54"
        stroke="#fff"
        strokeOpacity=".7"
        strokeWidth="5"
      />
      {range(8).map((i) => (
        <Figure key={i} x={190 + i * 33} y={120} headY={76 + (i % 2) * 5} />
      ))}
    </>
  ),
  tasks: (
    <>
      <rect x="184" y="26" width="120" height="66" rx="5" fill="#2b2140" />
      <rect
        x="191"
        y="33"
        width="106"
        height="52"
        fill="#5cc6dc"
        opacity=".8"
      />
      <path d="M238 92h12v12h-12Z" fill="#2b2140" />
      <rect y="103" width="330" height="17" />
      <rect x="36" y="18" width="96" height="62" fill="#fff" opacity=".75" />
      <path
        d="M36 36h96M60 18v62M84 18v62M108 18v62M36 58h96"
        stroke={SHADOW}
        strokeWidth="2.5"
      />
    </>
  ),
  answers: [56, 112].map((shelf) => (
    <g key={shelf}>
      <rect x="18" y={shelf} width="234" height="6" />
      {[34, 40, 30, 38, 26, 40, 33, 37, 28, 41, 35, 30, 38, 32].map(
        (height, i) => (
          <rect
            key={i}
            x={24 + i * 17}
            y={shelf - height}
            width="12"
            height={height}
            fill={["#7a4216", "#a65e2a", "#5b3a6e"][(i * 7 + shelf) % 3]}
          />
        ),
      )}
    </g>
  )),
  access: ["#8c4c3b", "#5b48a4", "#2c7480", "#5e3a36"].map((fill, i) => (
    <g key={fill}>
      <rect x={28 + i * 94} y="22" width="58" height="98" fill={fill} />
      <circle cx={76 + i * 94} cy="74" r="4" fill="#ffe6a8" />
    </g>
  )),
  suggestions: (
    <>
      <rect x="24" y="14" width="150" height="78" rx="3" fill="#6b3d28" />
      {[
        [33, 23, 56, 60, "#fff3dc"],
        [96, 23, 34, 27, "#8fd3e0"],
        [136, 23, 30, 27, "#f4a582"],
        [96, 56, 30, 27, "#f4cb63"],
        [132, 56, 34, 27, "#b9adf6"],
      ].map(([x, y, width, height, fill]) => (
        <rect
          key={String(fill)}
          x={x}
          y={y}
          width={width}
          height={height}
          rx="2"
          fill={String(fill)}
        />
      ))}
      <circle cx="214" cy="44" r="13" />
      <path d="M192 112v-28q0-20 22-20t22 20v28Z" />
    </>
  ),
};

function LitWindow({
  window: w,
  order,
  light,
}: {
  window: Window;
  order: number;
  light: string;
}) {
  const panes = Math.max(2, Math.round(w.width / 115));
  return (
    <g
      transform={`translate(${w.x} ${w.y})`}
      style={{ "--order": order } as React.CSSProperties}
    >
      <rect
        x="-8"
        y="-8"
        width={w.width + 16}
        height={w.height + 16}
        rx="3"
        fill={OUTLINE}
      />
      <g className={styles.light} fill={SHADOW}>
        <rect width={w.width} height={w.height} fill={light} />
        {VIEWS[w.room]}
      </g>
      {range(panes - 1).map((i) => (
        <path
          key={i}
          d={`M${Math.round((w.width * (i + 1)) / panes)} 0v${w.height}`}
          stroke={OUTLINE}
          strokeWidth="6"
        />
      ))}
      <rect
        x="-14"
        y={w.height + 8}
        width={w.width + 28}
        height="8"
        rx="2"
        fill={TRIM}
      />
    </g>
  );
}

/**
 * A plain three storey campus building at dusk. Every window is a room
 * further down the page, and their lights come on one after another once it
 * has been seen (`LitOnceSeen`).
 */
export function CampusBuilding() {
  const id = useId();
  const wall = `${id}wall`;
  const light = `${id}light`;
  const doorway = `${id}doorway`;
  return (
    <svg className={styles.building} viewBox="0 0 1000 640" aria-hidden="true">
      <defs>
        <linearGradient id={wall} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a3f63" />
          <stop offset="1" stopColor="#2f2742" />
        </linearGradient>
        <linearGradient id={light} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffdd93" />
          <stop offset="1" stopColor="#f0a04b" />
        </linearGradient>
        <linearGradient id={doorway} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9b440" />
          <stop offset="1" stopColor="#b97f1d" />
        </linearGradient>
      </defs>
      <path d="M700 18h96v30h-96ZM822 28h44v20h-44Z" fill="#3a3148" />
      <rect x="60" y="58" width="880" height="552" fill={`url(#${wall})`} />
      {range(38).map((i) => (
        <path
          key={i}
          d={`M60 ${84 + i * 14}H940`}
          stroke="#fff"
          strokeOpacity=".035"
          strokeWidth="2"
        />
      ))}
      <rect x="44" y="42" width="912" height="22" rx="3" fill={TRIM} />
      <rect x="44" y="42" width="912" height="6" rx="3" fill="#8b7db0" />
      <path d="M60 236h880v11H60ZM60 412h880v11H60Z" fill="#5a4e78" />
      {WINDOWS.map((w, order) => (
        <LitWindow
          key={w.room}
          window={w}
          order={order}
          light={`url(#${light})`}
        />
      ))}
      <g transform="translate(-354)">
        <path d="M450 610 390 640H640L580 610Z" fill="#ffcf80" opacity=".3" />
        <rect x="438" y="450" width="154" height="160" fill={OUTLINE} />
        <path
          d="M448 460h64v150h-64ZM518 460h64v150h-64Z"
          fill={`url(#${doorway})`}
        />
        <path
          d="M458 472h44v62h-44ZM528 472h44v62h-44Z"
          fill="#fff0c4"
          opacity=".85"
        />
        <path
          d="M506 540v24M524 540v24"
          stroke="#5a3a08"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path d="M422 432h186v14H422Z" fill="#8b7db0" />
      </g>
      <rect x="40" y="606" width="920" height="8" fill="#241d33" />
    </svg>
  );
}
