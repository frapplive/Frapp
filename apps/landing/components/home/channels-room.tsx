import { Hash } from "lucide-react";
import Link from "next/link";
import { ROUTES } from "../../lib/site";
import styles from "./channels-room.module.css";
import home from "./home.module.css";
import { tintFor } from "./people";
import { Room } from "./rooms";
import rooms from "./rooms.module.css";

type Said = { initials: string; name: string; text: string };

const TESS = { initials: "TV", name: "Tess" };
const SAM = { initials: "SW", name: "Sam" };
const AVA = { initials: "AC", name: "Ava" };
const LUKE = { initials: "LA", name: "Luke" };
const JONAH = { initials: "JP", name: "Jonah" };
const GRACE = { initials: "GM", name: "Grace" };
const PRIYA = { initials: "PR", name: "Priya" };
const NORA = { initials: "NL", name: "Nora" };
const DEVIN = { initials: "DO", name: "Devin" };

const CHANNELS: { name: string; said: Said[] }[] = [
  {
    name: "formal",
    said: [
      {
        ...TESS,
        text: "the riverhouse says we can hang lights if they're down that night",
      },
      { ...SAM, text: "bus quotes are in, $640 and $815" },
      { ...AVA, text: "does the $640 one have a bathroom" },
      { ...SAM, text: "it has a bucket" },
      { ...TESS, text: "$815 then" },
    ],
  },
  {
    name: "intramurals",
    said: [
      { ...LUKE, text: "we play at 8 and we have four people" },
      { ...JONAH, text: "i can play but i have never seen basketball" },
      { ...LUKE, text: "five people" },
      { ...GRACE, text: "what time wednesday" },
      { ...LUKE, text: "8 grace" },
    ],
  },
  {
    name: "recruitment",
    said: [
      { ...PRIYA, text: "kickoff is thursday at 7 in the student union" },
      { ...NORA, text: "i'll bring the sign" },
      { ...DEVIN, text: "the sign says 2024" },
      { ...NORA, text: "i'll bring tape" },
    ],
  },
];

/** What each person wears on the sofa, and how much taller or shorter they sit. */
const SITTING: Record<string, { top: string; lower: number }> = {
  TV: { top: "#2f7f92", lower: 0 },
  SW: { top: "#c99a2e", lower: -9 },
  AC: { top: "#4c9a68", lower: 7 },
  LA: { top: "#6a56c0", lower: -5 },
  JP: { top: "#b8593c", lower: 6 },
  GM: { top: "#b0487a", lower: -1 },
  PR: { top: "#b8593c", lower: 5 },
  NL: { top: "#6a56c0", lower: -7 },
  DO: { top: "#7d6fd0", lower: 2 },
};
const SEATS = [112, 230, 348];

/** The three people from the channel above, on one sofa. */
function Sofa({ people }: { people: string[] }) {
  return (
    <svg className={styles.sofa} viewBox="0 0 460 226" aria-hidden="true">
      <path d="M40 226v-30h16v30ZM404 226v-30h16v30Z" fill="#3a1d15" />
      <rect x="24" y="74" width="412" height="126" rx="34" fill="#93492f" />
      {people.map((initials, i) => {
        const x = SEATS[i]!;
        const { back, front } = tintFor(initials);
        const { top, lower } = SITTING[initials]!;
        return (
          <g key={initials} transform={`translate(${x} ${lower})`}>
            <path
              d="M-52 166V126c0-28 20-42 44-43h16c24 1 44 15 44 43V166Z"
              fill={top}
            />
            <path d="M-11 66h22v18q-11 10-22 0Z" fill={back} />
            <circle cy="38" r="34" fill={back} stroke={front} strokeWidth="2" />
            <text
              y="45"
              fill={front}
              fontSize="19"
              fontWeight="600"
              textAnchor="middle"
            >
              {initials}
            </text>
          </g>
        );
      })}
      <rect x="55" y="134" width="350" height="58" rx="18" fill="#bb6443" />
      <rect x="68" y="134" width="324" height="5" rx="2.5" fill="#d98a68" />
      <rect x="4" y="76" width="56" height="120" rx="24" fill="#a75336" />
      <rect x="400" y="76" width="56" height="120" rx="24" fill="#a75336" />
      <rect x="18" y="186" width="424" height="16" rx="6" fill="#7a3a25" />
    </svg>
  );
}

/** The lounge: three channels, and the people talking in each. */
export function ChannelsRoom() {
  return (
    <Room name="channels" className={styles.lounge} labelledBy="channels-title">
      <div className={rooms.inside}>
        <div className={rooms.heading}>
          <h2 id="channels-title">
            You can give each event its own channel, so the plans don&apos;t get
            buried
          </h2>
          <p className={`${home.say} ${home.beside}`}>
            People join your chapter from one link, and if you&apos;re on
            GroupMe now, you can{" "}
            <Link href={ROUTES.compareGroupMe}>see how the two compare</Link>.
          </p>
        </div>
        <div className={styles.channels}>
          {CHANNELS.map((channel) => (
            <div key={channel.name} className={styles.channel}>
              <h3>
                <Hash size={19} strokeWidth={1.75} aria-hidden="true" />
                {channel.name}
              </h3>
              {channel.said.map((message) => {
                const { back, front } = tintFor(message.initials);
                return (
                  <div key={message.text} className={styles.message}>
                    <span
                      className={styles.face}
                      style={{ background: back, color: front }}
                      aria-hidden="true"
                    >
                      {message.initials}
                    </span>
                    <div>
                      <b>{message.name}</b>
                      <p>{message.text}</p>
                    </div>
                  </div>
                );
              })}
              <Sofa
                people={[...new Set(channel.said.map((m) => m.initials))]}
              />
            </div>
          ))}
        </div>
      </div>
    </Room>
  );
}
