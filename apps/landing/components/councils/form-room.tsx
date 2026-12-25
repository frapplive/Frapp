import { Person } from "../building/bust";
import { PhonePicture } from "../building/phone-frame";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Crest } from "../site/crest";
import { CLOTHS, COUNCIL_CLOTH, type TentName } from "./chapters";
import styles from "./form-room.module.css";
import { PickPipes } from "./pick-pipes";
import form from "./pictures/form-picks.webp";

/** The chapters ticked on the form, in its order, and who is at each one's table. */
const PICKED: { name: TentName; officer: string }[] = [
  { name: "Delta Rho", officer: "MH" },
  { name: "Gamma Sigma Rho", officer: "JT" },
  { name: "Lambda Mu", officer: "PC" },
];

/** The code on the council's sign, which opens frapp.live: a row of 25 squares in each number. */
const CODE =
  "1fce87f 104ce41 175b25d 1753f5d 175395d 1056641 1fd557f 001e200 17c2f7c 07b59a2 09c73fb 00b76a1 0476ef7 13215aa 14ecefb 16bd0b1 16c1ff4 0018118 1fcb557 1056518 17563f7 175db5f 1750c0d 1045bb9 1fd143f";
const SQUARES = CODE.split(" ")
  .flatMap((row, y) =>
    [...parseInt(row, 16).toString(2).padStart(25, "0")].map((square, x) =>
      square === "1" ? `M${x} ${y}h1v1h-1Z` : "",
    ),
  )
  .join("");

const onCloth = (cloth: string) =>
  ({ "--cloth": cloth }) as React.CSSProperties;

/** The council's own tent: one form on a phone, and the three chapters ticked on it hearing about it. */
export function FormRoom() {
  return (
    <Room className={styles.tent} labelledBy="form-title">
      <div className={styles.awning} aria-hidden="true" />
      <div className={rooms.inside}>
        <h2 id="form-title">Students fill out one form</h2>
        <PickPipes className={styles.tables}>
          <div
            className={styles.council}
            style={onCloth(COUNCIL_CLOTH)}
            aria-hidden="true"
          >
            <div className={styles.behind}>
              <Person
                className={styles.person}
                who="JR"
                shirt={COUNCIL_CLOTH}
              />
              <div className={styles.sign}>
                <b>Sign up for recruitment</b>
                <svg viewBox="0 0 25 25" shapeRendering="crispEdges">
                  <path d={SQUARES} fill="#1b1613" />
                </svg>
                <span>Interfraternity Council</span>
              </div>
            </div>
            <span className={styles.cloth}>Interfraternity Council</span>
          </div>
          <PhonePicture
            className={styles.phone}
            time="3:41"
            picture={form}
            label="The council's sign-up form on a phone, a list of 14 chapters with Delta Rho, Gamma Sigma Rho and Lambda Mu ticked"
            data-pipe="form"
          />
          <ul className={styles.chapters}>
            {PICKED.map(({ name, officer }) => (
              <li key={name} style={onCloth(CLOTHS[name].cloth)}>
                <h3>{name}</h3>
                <div className={styles.got} data-pipe="got">
                  <p className={styles.from}>
                    <span>
                      <Crest width={12} height={14} />
                    </span>
                    Frapp
                    <span>now</span>
                  </p>
                  <b>New sign-up</b>
                  <p>
                    Owen Nguyen picked your chapter on the Interfraternity
                    Council form.
                  </p>
                </div>
                <Person
                  className={styles.person}
                  who={officer}
                  shirt={CLOTHS[name].cloth}
                />
                <span className={styles.cloth}>{name}</span>
              </li>
            ))}
          </ul>
        </PickPipes>
      </div>
    </Room>
  );
}
