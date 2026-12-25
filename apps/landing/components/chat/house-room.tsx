import Image from "next/image";
import { PhonePicture } from "../building/phone-frame";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import words from "../building/words.module.css";
import { House } from "./house";
import styles from "./house-room.module.css";
import execApp from "./pictures/exec-app.webp";
import execWeb from "./pictures/exec-web.webp";
import execWho from "./pictures/exec-who.webp";
import { AtticPipe } from "./pipes";

const WHO = "The President, the Secretary and the Treasurer can see it.";
const EXEC = `# exec in Frapp, with its settings open. ${WHO}`;

/** The house with a room for each channel, and exec's own settings beside it: as much of the app as there is room for. */
export function HouseRoom() {
  return (
    <Room className={styles.wall} labelledBy="exec-title">
      <div className={rooms.inside}>
        <AtticPipe className={styles.columns}>
          <div className={styles.window}>
            <div className={styles.bar} aria-hidden="true">
              <i />
              <i />
              <i />
              <span>app.frapp.live</span>
            </div>
            <Image src={execWeb} alt={EXEC} unoptimized data-pipe="exec" />
          </div>
          <div>
            <h2 id="exec-title">Give exec its own channel</h2>
            <p className={words.say}>You pick who sees each channel.</p>
            <House className={styles.house} data-pipe="house" />
          </div>
          <PhonePicture
            className={styles.phone}
            time="9:41"
            picture={execApp}
            label={EXEC}
          />
          <div className={styles.card}>
            <Image
              src={execWho}
              alt={`The settings for # exec. ${WHO}`}
              unoptimized
            />
          </div>
        </AtticPipe>
      </div>
    </Room>
  );
}
