import { PhoneFrame } from "../building/phone-frame";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import words from "../building/words.module.css";
import { Crest } from "../site/crest";
import { Bed } from "./bed";
import styles from "./bedroom.module.css";

/** Campus at the end of the day, and a couple of lights still on. */
function Window({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 250 200" aria-hidden="true">
      <defs>
        <linearGradient id="bedroom-sky" x2="0" y2="1">
          <stop stopColor="#2a2452" />
          <stop offset=".6" stopColor="#7a4a78" />
          <stop offset="1" stopColor="#e08a5a" />
        </linearGradient>
      </defs>
      <path d="M0 0h250v200H0Z" fill="#efe2cf" />
      <path d="M12 12h226v176H12Z" fill="url(#bedroom-sky)" />
      <circle cx="188" cy="60" r="15" fill="#ffe9b8" />
      <g fill="#fff">
        <circle cx="52" cy="44" r="1.8" />
        <circle cx="96" cy="70" r="1.5" />
        <circle cx="106" cy="34" r="1.8" />
      </g>
      <path d="M12 188v-40h40v-18h36v30h42v-22h50v14h58v36Z" fill="#2a1f42" />
      <path
        d="M60 140h7v9h-7ZM74 140h7v9h-7ZM140 150h7v9h-7ZM156 150h7v9h-7ZM196 164h7v9h-7ZM24 160h7v9h-7Z"
        fill="#ffcf80"
      />
      <path d="M120 12h10v176h-10ZM12 94h226v10H12Z" fill="#efe2cf" />
    </svg>
  );
}

function Nightstand({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 180 330" aria-hidden="true">
      <defs>
        <radialGradient id="bedroom-glow">
          <stop stopColor="#ffe08a" stopOpacity=".42" />
          <stop offset="1" stopColor="#ffe08a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="90" cy="70" r="90" fill="url(#bedroom-glow)" />
      <path d="M58 12h64l24 84H34Z" fill="#ffe3a6" />
      <path d="M58 12h64l4 13H54Z" fill="#fff3cf" />
      <path d="M83 96h14v56H83Z" fill="#8f7fe0" />
      <path d="M62 150h56q8 0 8 12v12H54v-12q0-12 8-12Z" fill="#6a56c0" />
      <ellipse cx="90" cy="323" rx="84" ry="7" opacity=".3" />
      <path d="M22 236h12v86H22ZM146 236h12v86h-12Z" fill="#6b4022" />
      <path d="M4 174h172v14H4Z" fill="#d9a06b" />
      <path d="M14 188h152v52H14Z" fill="#8a5536" />
      <path d="M24 196h132v36H24Z" fill="#9c6340" />
      <circle cx="90" cy="214" r="5.5" fill="#f4cb63" />
    </svg>
  );
}

/** Your bedroom, half an hour before the weekly meeting. The cat opens an eye when your phone goes off. */
export function Bedroom() {
  return (
    <Room className={styles.bedroom} labelledBy="reminder-title">
      <div className={`${rooms.inside} ${styles.scene}`}>
        <div className={styles.words}>
          <h2 id="reminder-title">Get a reminder before required events</h2>
          <p className={words.say}>
            See your events in Apple, Google or Outlook calendar too.
          </p>
        </div>
        <Window className={styles.window} />
        <div className={styles.phone}>
          <PhoneFrame label="A locked phone at 6:30 on Sunday, November 29">
            <div className={styles.wallpaper}>
              <p>Sunday, November 29</p>
              <b>6:30</b>
            </div>
          </PhoneFrame>
          <div className={styles.reminder}>
            <span className={styles.icon}>
              <Crest width={20} height={24} />
            </span>
            <div>
              <p className={styles.title}>
                <strong>Weekly meeting</strong>
                <small>now</small>
              </p>
              <p>
                Starts in 30&nbsp;minutes ·{" "}
                <span>Student union · Required</span>
              </p>
            </div>
          </div>
        </div>
        <Nightstand className={styles.nightstand} />
        <Bed />
      </div>
    </Room>
  );
}
