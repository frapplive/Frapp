import { YOU } from "../building/people";
import { Someone } from "./someone";

/** Somebody in a room: how far across it, and how much higher they stand than the people in front of them. */
type InRoom = readonly [who: string, across: number, higher?: number];

type Channel = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  paint: string;
  head: number;
  people: readonly InRoom[];
  /** What else is in there. */
  thing?: React.ReactNode;
};

const NoticeBoard = (
  <>
    <rect x="418" y="306" width="60" height="50" rx="4" fill="#fbf5ea" />
    <path
      d="M427 319h42M427 329h42M427 339h26"
      stroke="#b9a98d"
      strokeWidth="3"
    />
  </>
);
const Ball = (
  <g transform="translate(226 561)">
    <circle r="16" fill="#fbf7ef" />
    <path d="M0-6.5 6.2-2 3.8 5.3H-3.8L-6.2-2Z" fill="#241d2b" />
    <path
      d="M0-6.5V-12M6.2-2l5.6-2M3.8 5.3l3.6 5M-3.8 5.3l-3.6 5M-6.2-2l-5.6-2"
      stroke="#241d2b"
      strokeWidth="1.5"
    />
    <path
      d="M-5-15.2Q0-11 5-15.2 0-17-5-15.2ZM15.9-1.5Q11.5-4 12.6-9.8 15.6-6 15.9-1.5ZM11 11.6Q7.5 9.6 5.2 15.1 9 13.9 11 11.6ZM-11 11.6Q-7.5 9.6-5.2 15.1-9 13.9-11 11.6ZM-15.9-1.5Q-11.5-4-12.6-9.8-15.6-6-15.9-1.5Z"
      fill="#241d2b"
    />
  </g>
);
const MirrorBall = (
  <g transform="translate(88.7 59.9) scale(.86)">
    <circle cx="448" cy="470" r="19" fill="#e9dff5" />
    <path
      d="M448 428v23M430 464h36M429 472h38M448 451v38M438 453q-6 17 0 34M458 453q6 17 0 34"
      fill="none"
      stroke="#a993c9"
      strokeWidth="1.6"
    />
  </g>
);

const CHANNELS: readonly Channel[] = [
  {
    name: "# general",
    x: 60,
    y: 258,
    width: 234,
    height: 156,
    paint: "#4d3f8f",
    head: 18.5,
    people: [
      ["DO", 35, 32],
      ["LA", 76, 32],
      ["TV", 117, 32],
      ["AC", 158, 32],
      ["NL", 199, 32],
      ["OB", 55.5, -4],
      ["JP", 96.5, -4],
      ["SW", 137.5, -4],
      ["JE", 178.5, -4],
    ],
  },
  {
    name: "# announcements",
    x: 308,
    y: 258,
    width: 192,
    height: 156,
    paint: "#8a5f14",
    head: 25,
    people: [["PR", 52]],
    thing: NoticeBoard,
  },
  {
    name: "# intramurals",
    x: 60,
    y: 428,
    width: 190,
    height: 160,
    paint: "#2f6f58",
    head: 25,
    people: [
      ["OB", 44],
      ["QT", 100],
    ],
    thing: Ball,
  },
  {
    name: "# formal",
    x: 264,
    y: 428,
    width: 236,
    height: 160,
    paint: "#9c3f63",
    head: 25,
    people: [
      ["KT", 44],
      ["BP", 98],
      ["EM", 152],
    ],
    thing: MirrorBall,
  },
];

/** The floor of a room, and how many heads tall somebody is over it. */
const FLOOR = 12;
const HEADS_TALL = 4;

function ChannelRoom({
  name,
  x,
  y,
  width,
  height,
  paint,
  head,
  people,
  thing,
}: Channel) {
  const floor = y + height - FLOOR;
  return (
    <>
      <rect x={x} y={y} width={width} height={height} fill={paint} />
      <rect x={x} y={floor} width={width} height={FLOOR} opacity=".28" />
      {thing}
      {people.map(([who, across, higher = -2]) => (
        <Someone
          key={who}
          who={who}
          x={x + across}
          top={floor - higher - HEADS_TALL * head}
          bottom={Math.max(floor, floor - higher)}
          head={head}
        />
      ))}
      <text x={x + 12} y={y + 28} fill="#fff" fontSize="20" fontWeight="600">
        {name}
      </text>
    </>
  );
}

/** Around a table under the roof. */
const EXEC = [
  ["PR", 206],
  ["CH", 280],
  [YOU, 354],
] as const;

function Attic() {
  return (
    <>
      <defs>
        <radialGradient id="attic-light" cy=".3" r=".6">
          <stop stopColor="#ffd98a" stopOpacity=".5" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M280 52 72 222v22h416v-22Z" fill="#3b2d52" />
      <path d="M280 52 72 222v22h416v-22Z" fill="url(#attic-light)" />
      <rect x="72" y="232" width="416" height={FLOOR} opacity=".28" />
      <path d="M280 52v34" stroke="#1b1524" strokeWidth="3" />
      <path d="M264 100q2-14 16-14t16 14Z" fill="#f4cb63" />
      <ellipse cx="280" cy="101" rx="9" ry="4" fill="#fff0c4" />
      {EXEC.map(([who, x]) => (
        <Someone key={who} who={who} x={x} top={140} bottom={232} head={23} />
      ))}
      <rect x="150" y="212" width="260" height="8" rx="3" fill="#d39a6b" />
      <path d="M164 220h8v12h-8ZM388 220h8v12h-8Z" fill="#8a5536" />
      <text
        x="280"
        y="128"
        fill="#fff"
        fontSize="20"
        fontWeight="600"
        textAnchor="middle"
      >
        # exec
      </text>
    </>
  );
}

/** The chapter's house with its front off. */
export function House({
  className,
  "data-pipe": pipe,
}: {
  className?: string;
  "data-pipe"?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 560 600"
      role="img"
      aria-label="A house with a room for each channel. Exec has the attic."
      data-pipe={pipe}
    >
      <path d="M420 40h44v132h-44Z" fill="#8a3b2a" />
      <path d="M414 34h56v14h-56Z" fill="#a84c37" />
      <path d="M280 6 6 232h40v368h468V232h40Z" fill="#f0e3cd" />
      <path d="M280 6 0 237l12 14L280 32l268 219 12-14Z" fill="#1f626d" />
      <path d="M280 6 0 237l5 6L280 17l275 226 5-6Z" fill="#4aa3b0" />
      <Attic />
      {CHANNELS.map((channel) => (
        <ChannelRoom key={channel.name} {...channel} />
      ))}
    </svg>
  );
}
