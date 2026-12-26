import { YOU } from "../building/people";
import { Dog } from "../building/dog";
import { Lamplight } from "./lamplight";
import styles from "./hero.module.css";
import {
  EatingPizza,
  LeaningOver,
  OnALaptop,
  Waving,
  WithAMug,
} from "./sitters";
import { StoneWall, WallLamp } from "./stone-wall";
import { Valley } from "./valley";

type OnTheWall = {
  who: string;
  x: number;
  doing: React.ComponentType<{ who: string }>;
  /** Only where there is room for them. */
  className?: string;
};
type Town = {
  size: readonly [width: number, height: number];
  /** Where the river meets the sky. */
  river: { x: number; y: number; scale: number };
  firstHouses: { middle: number; near: number };
  wall: { top: number; scale: number };
  /** How far everything goes on past either edge of the picture. */
  beyond: number;
  people: { scale: number; all: readonly OnTheWall[] };
  dog: { x: number; scale: string };
  /** What there is no room for on a phone. */
  pizza?: number;
  lamps: readonly { x: number; className?: string }[];
};

const TOWNS = {
  wide: {
    size: [1440, 720],
    river: { x: 985, y: 236, scale: 1 },
    firstHouses: { middle: 0, near: 0 },
    wall: { top: 560, scale: 1 },
    beyond: 1250,
    people: {
      scale: 1.02,
      all: [
        { who: "JP", x: 610, doing: EatingPizza },
        { who: YOU, x: 742, doing: OnALaptop },
        { who: "NL", x: 872, doing: LeaningOver },
        { who: "CH", x: 1188, doing: WithAMug },
        { who: "DO", x: 1306, doing: Waving, className: styles.from1100 },
      ],
    },
    dog: { x: 404, scale: ".98" },
    pizza: 498,
    lamps: [{ x: 62, className: styles.from1200 }, { x: 1086 }],
  },
  narrow: {
    size: [430, 500],
    river: { x: 300, y: 150, scale: 0.66 },
    firstHouses: { middle: 1, near: 3 },
    wall: { top: 392, scale: 0.78 },
    beyond: 200,
    people: {
      scale: 0.78,
      all: [
        { who: "JP", x: 82, doing: EatingPizza },
        { who: YOU, x: 180, doing: OnALaptop },
        { who: "NL", x: 278, doing: LeaningOver },
      ],
    },
    dog: { x: 366, scale: "-.56 .56" },
    lamps: [],
  },
} satisfies Record<string, Town>;

function PizzaBox() {
  return (
    <>
      <path d="M-56-12H56V0H-56Z" fill="#d6b48a" />
      <path d="M-56-12-68-66H44L56-12Z" fill="#e8caa2" />
      <path d="M-50-20-59-60H37L46-20Z" fill="#f3dcbb" />
      <circle
        cx="-6"
        cy="-40"
        r="13"
        fill="none"
        stroke="#c5452f"
        strokeWidth="3.5"
      />
      <path d="M-56-12H56v3H-56Z" fill="#fff" opacity=".35" />
    </>
  );
}

/** How far under the top of the wall somebody `Seated` on it has their feet. */
const FEET = 66;

/** Troy at sunset, with some of the chapter on the wall over the river. */
export function RiverTown({ size }: { size: keyof typeof TOWNS }) {
  const { river, firstHouses, wall, beyond, people, dog, pizza, lamps }: Town =
    TOWNS[size];
  const [width, height] = TOWNS[size].size;
  const sun = `about-sun-${size}`;
  const water = `about-river-${size}`;
  const lamplight = `about-wall-lamp-${size}`;
  const onTheWall = (x: number) => `translate(${x} ${wall.top + 1})`;
  return (
    <svg
      className={`${styles.town} ${styles[size]}`}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={sun}>
          <stop stopColor="#ffdf9a" stopOpacity=".85" />
          <stop offset=".3" stopColor="#ffb37a" stopOpacity=".36" />
          <stop offset=".65" stopColor="#ff9a6a" stopOpacity=".1" />
          <stop offset="1" stopColor="#ff9a6a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={water} x2="0" y2="1">
          <stop stopColor="#f3ab72" />
          <stop offset=".45" stopColor="#a5617a" />
          <stop offset="1" stopColor="#57406e" />
        </linearGradient>
        <Lamplight id={lamplight} />
      </defs>
      <g transform={`translate(${river.x} ${river.y}) scale(${river.scale})`}>
        <Valley
          from={Math.round((-beyond - river.x) / river.scale)}
          to={Math.round((width + beyond - river.x) / river.scale)}
          down={Math.round((wall.top + 20 - river.y) / river.scale)}
          firstHouses={firstHouses}
          fills={{ sun, river: water }}
        />
      </g>
      <g transform={`translate(0 ${wall.top}) scale(${wall.scale})`}>
        <StoneWall
          from={Math.round(-beyond / wall.scale)}
          to={Math.round((width + beyond) / wall.scale)}
        />
      </g>
      {lamps.map(({ x, className }) => (
        <g
          key={x}
          className={className}
          transform={`translate(${x} ${wall.top}) scale(${wall.scale})`}
        >
          <WallLamp glow={lamplight} />
        </g>
      ))}
      {pizza ? (
        <g transform={onTheWall(pizza)}>
          <PizzaBox />
        </g>
      ) : null}
      {people.all.map(({ who, x, doing: Doing, className }) => (
        <g
          key={who}
          className={className}
          transform={`translate(${x} ${(wall.top + FEET * people.scale).toFixed(1)}) scale(${people.scale})`}
        >
          <Doing who={who} />
        </g>
      ))}
      <g transform={`${onTheWall(dog.x)} scale(${dog.scale})`}>
        <Dog />
      </g>
    </svg>
  );
}
