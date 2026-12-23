import { PRICE_HEADING, ROUTES } from "../../lib/site";
import { Bust } from "../building/bust";
import { YOU } from "../building/people";
import words from "../building/words.module.css";
import { ShareButton } from "../site/share-button";
import { StartLink } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./lobby.module.css";

const INCLUDED = [
  "Chat",
  "Events",
  "Tasks",
  "Documents",
  "Recording meetings",
  "Frapp Intelligence",
];
const WORKS_ON = ["iPhone", "Mac", "Windows", "Any browser"];

function Slat({
  y,
  height,
  fill = "#b97d53",
}: {
  y: number;
  height: number;
  fill?: string;
}) {
  return (
    <>
      <rect x="24" y={y} width="412" height={height} rx="4" fill={fill} />
      <rect x="24" y={y} width="412" height="4" rx="2" fill="#e3ab81" />
    </>
  );
}

/** Your treasurer and you, on the bench across from the board. */
function Bench() {
  return (
    <svg className={styles.bench} viewBox="0 0 460 236">
      {[
        { who: "GM", x: 160 },
        { who: YOU, x: 284 },
      ].map(({ who, x }) => (
        <g key={who} transform={`translate(${x})`}>
          <path d="M-25 200h19v29h-19ZM6 200h19v29H6Z" fill="#4d4570" />
          <path d="M-29 227h23v7h-23ZM6 227h23v7H6Z" fill="#17121f" />
          <g transform="scale(.95)">
            <Bust who={who} to={212} />
          </g>
        </g>
      ))}
      <path d="M40 124h13v110H40ZM407 124h13v110h-13Z" fill="#6f4029" />
      <Slat y={126} height={19} />
      <Slat y={155} height={19} />
      <Slat y={190} height={15} fill="#9c6540" />
    </svg>
  );
}

/** The lobby: the price, and what it includes in letters on a felt board. */
export function Lobby({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.lobby} aria-labelledby="pricing-title">
      <WashField />
      <div className={styles.inside}>
        <div>
          <h1 id="pricing-title">{PRICE_HEADING}</h1>
          <p className={words.say}>
            Frapp is your chapter&apos;s group chat, and its AI, Frapp
            Intelligence, writes up your meetings and answers questions from
            your minutes, files and calendar.
          </p>
          <div className={styles.buttons}>
            <StartLink href={startUrl} surface="hero" />
            <ShareButton surface="hero" to="treasurer" path={ROUTES.pricing} />
          </div>
          <p className={styles.terms}>You don&apos;t need a card to start.</p>
        </div>
        <div className={styles.board}>
          <div className={styles.felt}>
            <div>
              <h2>What&apos;s included</h2>
              <ul>
                {INCLUDED.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <h2>Works on</h2>
              <ul>
                {WORKS_ON.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <p>Recording is on iPhone for now, and Android is on the way</p>
          </div>
        </div>
      </div>
      <div className={styles.floor} aria-hidden="true">
        <Bench />
      </div>
    </section>
  );
}
