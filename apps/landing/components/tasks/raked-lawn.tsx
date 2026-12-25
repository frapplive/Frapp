import { Arm } from "../building/arms";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import { Camera } from "./camera";
import { Someone } from "../building/standing";
import styles from "./raked-lawn.module.css";
import { Raked, Yard } from "./yard";

const ANDRE = "AB";

/** Andre with a phone out, taking a picture. */
function Andre() {
  return (
    <svg className={styles.andre} viewBox="0 0 230 312" aria-hidden="true">
      <g transform="translate(110 300) scale(1.14)">
        <Someone who={ANDRE} />
        <g transform="translate(70 -160) rotate(4)">
          <rect
            x="-10.5"
            y="-30"
            width="21"
            height="44"
            rx="5"
            fill="#141218"
            stroke="#6b6478"
            strokeWidth="1.8"
          />
        </g>
        <Arm who={ANDRE} elbow={[62, -104]} hand={[68, -148]} />
      </g>
    </svg>
  );
}

/** The front lawn the next morning, raked, as Andre takes a photo of it. */
export function RakedLawn() {
  return (
    <Room className={styles.outside} labelledBy="photo-title">
      <Camera
        view={
          <>
            <div className={styles.behindCamera}>
              <Yard />
            </div>
            <Raked className={styles.raked} />
          </>
        }
      >
        <Yard className={styles.yard} />
        <div className={styles.words}>
          <h2 id="photo-title">Ask for a photo when it&apos;s done</h2>
          <p className={words.say}>You confirm it or send it back.</p>
        </div>
        <Andre />
      </Camera>
    </Room>
  );
}
