import { FileText, Hash, Lock, Send, type LucideIcon } from "lucide-react";
import styles from "./access-room.module.css";
import words from "../building/words.module.css";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";

type Thing = { name: string; Icon: LucideIcon; inside: React.ReactNode };

const GENERAL: Thing = {
  name: "general",
  Icon: Hash,
  inside: "212 signed up for the 5k",
};
const MINUTES: Thing = {
  name: "Meeting minutes",
  Icon: FileText,
  inside: <>Formal is April&nbsp;10, 19&nbsp;to&nbsp;3</>,
};
const EXEC: Thing = {
  name: "exec",
  Icon: Hash,
  inside: "budget is in the folder",
};
/** Somebody else's DM, which nobody here can open. */
const DM: Thing = { name: "Tess and Sam", Icon: Send, inside: "a DM" };
const THINGS = [GENERAL, MINUTES, EXEC, DM];

const DOORS: { who: string; opens: Thing[] }[] = [
  { who: "An officer", opens: [GENERAL, MINUTES, EXEC] },
  { who: "A member", opens: [GENERAL, MINUTES] },
  {
    who: "Frapp Intelligence, when that member asks",
    // It reads a channel's messages only from the people who said it may.
    opens: [{ ...GENERAL, inside: "only from people who allow it" }, MINUTES],
  },
  { who: "Another chapter", opens: [] },
];

/** The hallway: four doors, with the same four things behind each one. */
export function AccessRoom() {
  return (
    <Room name="access" className={styles.hallway} labelledBy="access-title">
      <div className={rooms.inside}>
        <div className={rooms.heading}>
          <h2 id="access-title">Your officers decide who can open what</h2>
          <p className={`${words.say} ${words.beside}`}>
            They can&apos;t open your DMs, though, and Frapp Intelligence
            doesn&apos;t read them. We also don&apos;t sell your information to
            advertisers.
          </p>
        </div>
        <ul className={styles.doors}>
          {DOORS.map(({ who, opens }) => (
            <li key={who}>
              <h3>{who}</h3>
              <div className={styles.door}>
                {THINGS.map((thing) => {
                  const open = opens.find((o) => o.name === thing.name);
                  return open ? (
                    <div key={thing.name} className={styles.thing}>
                      <open.Icon
                        size={19}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div>
                        <b>{open.name}</b>
                        <span>{open.inside}</span>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={thing.name}
                      className={`${styles.thing} ${styles.locked}`}
                    >
                      <Lock size={19} strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <b>
                          {thing.name}
                          <span className="sr-only">
                            {thing === DM ? ", a DM" : ""}, can&apos;t open it
                          </span>
                        </b>
                        {thing === DM ? (
                          <span aria-hidden="true">{thing.inside}</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Room>
  );
}
