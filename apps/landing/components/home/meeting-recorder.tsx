import { ChevronLeft, Ellipsis, Plus } from "lucide-react";
import { PhoneFrame } from "../building/phone-frame";
import { RecorderBar } from "../building/recorder-bar";
import styles from "./meeting-recorder.module.css";

const LABEL =
  "A phone recording the meeting in Frapp. It says 24 of 26 are here and that it's recording, with the notes somebody typed so far and a recorder at the bottom that shows the time and the sound.";

const NOTES = [
  ["7:06 PM", "Riverhouse or the hotel"],
  ["7:14 PM", "19 to 3, Riverhouse"],
  ["7:17 PM", "Sam is on buses"],
  ["7:22 PM", "City wants the 5K route by February 1"],
] as const;

/**
 * Frapp's own page for a meeting that is on
 * (`apps/mobile/frapp/events/event-page.tsx`), at the app's sizes, while an
 * officer records it.
 */
export function MeetingRecorder() {
  return (
    <div className={styles.recorder}>
      <PhoneFrame time="7:24" label={LABEL} className={styles.phone}>
        <div className={styles.page}>
          <div className={styles.header}>
            <span>
              <ChevronLeft strokeWidth={1.75} />
            </span>
            <span>
              <Ellipsis strokeWidth={1.75} />
            </span>
          </div>
          <p className={styles.kind}>Meeting</p>
          <p className={styles.title}>Weekly meeting</p>
          <p className={styles.when}>
            <em>Now</em> · Today, Sunday, November 15 ·
            7:00&nbsp;–&nbsp;8:00&nbsp;PM
          </p>
          <p className={`${styles.when} ${styles.here}`}>
            24 of 26 here · Until 8:00 PM · 2 excused<span>Recording</span>
          </p>
          <p className={styles.where}>Student union</p>
          <div className={styles.tabs}>
            <span>
              Agenda <small>3</small>
            </span>
            <span data-on>Notes</span>
            <span>People</span>
          </div>
          <div className={styles.notes}>
            {NOTES.map(([at, note]) => (
              <p key={at}>
                <b>{at}</b>
                {note}
              </p>
            ))}
          </div>
          <span className={styles.add}>
            <Plus strokeWidth={1.75} />
            Add a note
          </span>
        </div>
      </PhoneFrame>
      <RecorderBar className={styles.bar} />
    </div>
  );
}
