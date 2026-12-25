import { useId } from "react";
import {
  BOARDS,
  cordsFor,
  LAYOUTS,
  PANEL,
  RAISED,
  type BoardSize,
} from "./board-layout";
import { Glow } from "./glow";
import { Operator } from "./operator";
import { QUESTIONS, type Question } from "./questions";
import styles from "./board.module.css";

const WOOD = "#8d5230";
const DARK_WOOD = "#5b321f";
const LIT_WOOD = "#b9744a";

/** The wood of it, from its top left corner: an arched top, a dark panel, and a shelf over two drawers. */
function Cabinet({ size }: { size: BoardSize }) {
  const { width: w, height: h, shelfTop } = LAYOUTS[size];
  const { shelf, foot } = BOARDS[size];
  const edge = shelfTop + shelf - 10;
  const arch = (rise: number, y: number) =>
    `H${w * 0.3}Q${w / 2} ${rise} ${w * 0.7} ${y}`;
  const drawer = { width: w / 2 - 27, height: foot - 38 };
  return (
    <>
      <ellipse cx={w / 2} cy={h + 3} rx={w * 0.54} ry="10" opacity=".34" />
      <path
        d={`M16 ${h - 10}h40v10h-40ZM${w - 56} ${h - 10}h40v10h-40Z`}
        fill="#2c170f"
      />
      <path
        d={`M0 ${h - 8}V22q0-14 14-14${arch(-26, 8)}H${w - 14}q14 0 14 14V${h - 8}Z`}
        fill={WOOD}
      />
      <path
        d={`M0 27V22q0-14 14-14${arch(-26, 8)}H${w - 14}q14 0 14 14v5q0-13-14-13H${w * 0.7}Q${w / 2}-19 ${w * 0.3} 15H14q-14 0-14 12Z`}
        fill={LIT_WOOD}
      />
      <rect
        x="14"
        y={PANEL}
        width={w - 28}
        height={shelfTop - PANEL}
        rx="6"
        fill={DARK_WOOD}
      />
      <rect
        x="20"
        y={PANEL + 6}
        width={w - 40}
        height={shelfTop - PANEL - 12}
        rx="4"
        fill="#33201f"
      />
      <path
        d={`M4 ${shelfTop + 10}H${w - 4}L${w + 14} ${edge}H-14Z`}
        fill="#c4814f"
      />
      <path
        d={`M-14 ${edge}H${w + 14}v13q0 4-4 4H-10q-4 0-4-4Z`}
        fill={DARK_WOOD}
      />
      <path d={`M-14 ${edge}H${w + 14}v4H-14Z`} fill={LIT_WOOD} />
      <path d={`M0 ${edge + 17}H${w}v10H0Z`} opacity=".22" />
      {[18, w / 2 + 9].map((x) => (
        <rect
          key={x}
          x={x}
          y={edge + 32}
          {...drawer}
          rx="4"
          fill={DARK_WOOD}
          opacity=".5"
        />
      ))}
    </>
  );
}

/** Each socket under its name, with a lamp beside it. The ones the answer is in are lit. */
function Sockets({ size, asked }: { size: BoardSize; asked: Question }) {
  const glow = useId();
  const { sockets } = LAYOUTS[size];
  const type = BOARDS[size].names.size;
  return (
    <>
      <defs>
        <Glow id={glow} />
      </defs>
      {sockets.map(({ name, x, top, bottom, hole, width }) => (
        <g
          key={name}
          className={styles.socket}
          data-lit={asked.from.includes(name) || undefined}
        >
          <circle
            className={styles.glow}
            cx={x}
            cy={hole}
            r="34"
            fill={`url(#${glow})`}
          />
          <rect
            x={x - width / 2 - 2.5}
            y={top - 2.5}
            width={width + 5}
            height={bottom - top + 5}
            rx="4"
            fill="#d6ab55"
          />
          <rect
            className={styles.plate}
            x={x - width / 2}
            y={top}
            width={width}
            height={bottom - top}
            rx="2"
          />
          <text
            x={x}
            y={top + (bottom - top) * 0.7}
            fill="#2b2118"
            fontSize={type}
            fontWeight="600"
            textAnchor="middle"
          >
            {name}
          </text>
          <circle cx={x} cy={hole} r="15" fill="#d6ab55" />
          <circle
            cx={x}
            cy={hole}
            r="15"
            fill="none"
            stroke="#fff3cf"
            strokeWidth="1.5"
            opacity=".5"
          />
          <circle cx={x} cy={hole} r="8.5" fill="#170d10" />
          <circle
            className={styles.lamp}
            cx={x + 27}
            cy={hole}
            r="5.5"
            stroke="#d6ab55"
            strokeWidth="2"
          />
        </g>
      ))}
    </>
  );
}

/** From the card that's asked to where its answer is. */
function Cords({ size, asked }: { size: BoardSize; asked: Question }) {
  const cords = cordsFor(size, asked);
  return (
    <>
      <g
        transform="translate(2 3)"
        fill="none"
        stroke="#2a1410"
        strokeOpacity=".55"
        strokeLinecap="round"
      >
        {cords.map(({ path, width }) => (
          <path key={path} d={path} strokeWidth={width + 1.5} />
        ))}
      </g>
      {cords.map(({ path, width, end: [x, y] }) => (
        <g key={path}>
          <path
            d={path}
            fill="none"
            stroke="#fdc554"
            strokeWidth={width}
            strokeLinecap="round"
          />
          <circle cx={x} cy={y} r="8" fill="#fff0c4" />
          <circle cx={x} cy={y} r="4" fill="#c98f2a" />
        </g>
      ))}
    </>
  );
}

const share = (points: number, of: number) => `${(points / of) * 100}%`;

/** The switchboard at one size, with the questions to press lying on its shelf. */
export function Board({
  size,
  asked,
  onAsk,
}: {
  size: BoardSize;
  asked: Question;
  onAsk: (question: Question) => void;
}) {
  const { width, height, left, questions, shelf, you } = BOARDS[size];
  const { top, shelfTop, cards, ...cabinet } = LAYOUTS[size];
  return (
    <div
      className={styles.board}
      data-size={size}
      style={
        {
          aspectRatio: `${width} / ${height}`,
          "--unit": `calc(100cqw / ${width})`,
        } as React.CSSProperties
      }
    >
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <g transform={`translate(${left} ${top})`}>
          <Cabinet size={size} />
          <Sockets size={size} asked={asked} />
          <Cords size={size} asked={asked} />
        </g>
        {you ? (
          <Operator
            at={[you, top + cabinet.height]}
            cordTo={[
              left + cabinet.width + 8 - you,
              shelfTop + 10 + (shelf - 20) * 0.62 - cabinet.height,
            ]}
          />
        ) : null}
      </svg>
      <div
        className={styles.questions}
        style={
          {
            left: share(left + cards.left, width),
            top: share(top + cards.top, height),
            width: share(cards.width, width),
            height: share(cards.height, height),
            gridTemplateColumns: `repeat(${questions.columns}, 1fr)`,
            "--between": questions.gap[0],
            "--under": questions.gap[1],
            "--type": questions.size,
            "--raised": `${RAISED}px`,
          } as React.CSSProperties
        }
      >
        {QUESTIONS.map((question) => (
          <button
            key={question.id}
            type="button"
            aria-pressed={question === asked}
            data-pipe={question.id}
            onClick={() => onAsk(question)}
          >
            {question.asked}
          </button>
        ))}
      </div>
    </div>
  );
}
