import type { Point } from "../building/pipes";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { RecordedLink } from "../site/recorded-link";
import { OutlinedPageLink } from "../site/start-link";
import { ROUTES } from "../../lib/site";
import { SleepingDog } from "../building/dog";
import { FrontDoor, Lantern, WelcomeMat } from "./front-door";
import { Lamplight } from "./lamplight";
import { PottedPlant, Shoes } from "./on-the-porch";
import styles from "./porch.module.css";

type Pair = { at: Point; colour: string; scale?: number; turned?: boolean };
/** Everything is measured from the foot of the door. `door` is where that is in the picture. */
type PorchFront = {
  width: number;
  height: number;
  door: Point;
  scale: number;
  lanterns: number;
  plant?: Point;
  shoes: readonly Pair[];
  /** Shoes there is no room for on a phone. */
  moreShoes: readonly Pair[];
  dog: { at: Point; scale: number };
};
const PORCHES: Record<"wide" | "narrow", PorchFront> = {
  wide: {
    width: 1440,
    height: 590,
    door: [720, 440],
    scale: 1,
    lanterns: 216,
    plant: [-330, 30],
    shoes: [
      { at: [-560, 44], colour: "#c0603f" },
      { at: [-470, 66], colour: "#2f8ba0" },
      { at: [-640, 82], colour: "#7362cc" },
      { at: [-292, 92], colour: "#e9b440" },
      { at: [-392, 108], colour: "#4c9a68", turned: true },
      { at: [520, 52], colour: "#b84d80", turned: true },
      { at: [620, 86], colour: "#4f6fc0" },
      { at: [506, 112], colour: "#c0603f" },
    ],
    moreShoes: [],
    dog: { at: [342, 88], scale: 1.04 },
  },
  narrow: {
    width: 430,
    height: 540,
    door: [215, 356],
    scale: 0.8,
    lanterns: 182.5,
    shoes: [
      { at: [-190, 167.5], colour: "#2f8ba0" },
      { at: [-82.5, 190], colour: "#c0603f", turned: true },
    ],
    moreShoes: [
      { at: [-327.5, 75], colour: "#7362cc", scale: 0.95 },
      { at: [-312.5, 175], colour: "#e9b440" },
      { at: [327.5, 65], colour: "#b84d80", scale: 0.95, turned: true },
      { at: [312.5, 175], colour: "#4f6fc0", turned: true },
    ],
    dog: { at: [115, 197.5], scale: 1 },
  },
};

/** How far the floor goes on past the door on either side. */
const REACH = 1972;
const BOARD = 58;
/** The boards of the floor run toward you, so they are wider at the front. */
const BOARDS = Array.from({ length: 69 }, (_, i) => i - 34);

function Floor({ depth }: { depth: number }) {
  const front = BOARD + (34 * depth) / 154;
  return (
    <>
      <path d={`M-${REACH} 0H${REACH}V${depth}H-${REACH}Z`} fill="#4a4562" />
      <path d={`M-${REACH} 0H${REACH}V5H-${REACH}Z`} opacity=".35" />
      <path
        d={BOARDS.map(
          (i) => `M${i * BOARD} 0L${Math.round(i * front)} ${depth}`,
        ).join("")}
        stroke="#322e47"
        strokeWidth="2.4"
      />
    </>
  );
}

const Row = ({ shoes }: { shoes: readonly Pair[] }) =>
  shoes.map(({ at: [x, y], colour, scale = 1, turned }) => (
    <g
      key={`${x} ${y}`}
      transform={`translate(${x} ${y}) scale(${turned ? -scale : scale} ${scale})`}
    >
      <Shoes colour={colour} />
    </g>
  ));

/** The front of the house in the evening, with everybody's shoes outside. */
function HouseFront({ size }: { size: keyof typeof PORCHES }) {
  const { width, height, door, scale, lanterns, plant, ...porch } =
    PORCHES[size];
  const id = `about-door-${size}`;
  const glow = `url(#${id}-glow)`;
  return (
    <svg
      className={`${styles.house} ${styles[size]}`}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <Lamplight id={`${id}-glow`} />
      </defs>
      <g transform={`translate(${door.join(" ")}) scale(${scale})`}>
        {[-lanterns, lanterns].map((x) => (
          <g key={x} transform={`translate(${x} -274) scale(.96)`}>
            <Lantern glow={glow} />
          </g>
        ))}
        <FrontDoor id={id} />
        <Floor depth={(height - door[1]) / scale + 4} />
        <ellipse cy="66" rx="390" ry="84" fill={glow} opacity=".75" />
        <WelcomeMat />
        {plant && (
          <g transform={`translate(${plant.join(" ")})`}>
            <PottedPlant />
          </g>
        )}
        <Row shoes={porch.shoes} />
        <g className={styles.more}>
          <Row shoes={porch.moreShoes} />
        </g>
        <g
          transform={`translate(${porch.dog.at.join(" ")}) scale(${porch.dog.scale})`}
        >
          <SleepingDog />
        </g>
      </g>
    </svg>
  );
}

/** Our front door. The letter goes in when you go to send feedback. */
export function Porch() {
  return (
    <Room className={styles.porch} labelledBy="feedback">
      <div className={styles.words}>
        <h2 id="feedback">Your feedback is always welcome</h2>
        <p className={words.say}>We&apos;re here to build for you.</p>
        <div className={`${buttons.pair} ${styles.buttons}`}>
          <RecordedLink
            className={`${buttons.button} ${styles.feedback}`}
            href="mailto:team@frapp.live?subject=Feedback%20on%20Frapp"
            cta="send-feedback"
            surface="page"
          >
            Send feedback
          </RecordedLink>
          <OutlinedPageLink href={ROUTES.support} surface="page">
            Get support
          </OutlinedPageLink>
        </div>
      </div>
      <HouseFront size="wide" />
      <HouseFront size="narrow" />
    </Room>
  );
}
