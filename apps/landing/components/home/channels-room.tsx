import { Hash } from "lucide-react";
import Link from "next/link";
import { ROUTES } from "../../lib/site";
import styles from "./channels-room.module.css";
import words from "../building/words.module.css";
import { Bust } from "../building/bust";
import { tintFor } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";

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

/** How much taller or shorter each person sits. Devin and Nora share a sofa and a tint, so Devin's shirt is set here. */
const SITTING: Record<string, { lower: number; shirt?: string }> = {
  TV: { lower: 0 },
  SW: { lower: -9 },
  AC: { lower: 7 },
  LA: { lower: -5 },
  JP: { lower: 6 },
  GM: { lower: -1 },
  PR: { lower: 5 },
  NL: { lower: -7 },
  DO: { lower: 2, shirt: "#7d6fd0" },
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
        const { lower, shirt } = SITTING[initials]!;
        return (
          <g key={initials} transform={`translate(${x} ${lower})`}>
            <Bust who={initials} to={166} shirt={shirt} />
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
          <p className={`${words.say} ${words.beside}`}>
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
