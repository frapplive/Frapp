import { ArrowLeft } from "lucide-react";
import { Chairs } from "./chairs";
import words from "../building/words.module.css";
import styles from "./meeting-room.module.css";
import { MeetingRecorder } from "./meeting-recorder";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { PipeLayer } from "./task-pipes";

/**
 * The meeting room: a phone recording on the left, the minutes Frapp wrote up
 * on the screen, and the chapter in chairs facing it. The two underlined
 * sentences are piped through the floor to the tasks in the next room.
 */
export function MeetingRoom() {
  return (
    <Room name="meeting" className={styles.meeting} labelledBy="meeting-title">
      <PipeLayer room="meeting" />
      <div className={rooms.inside}>
        <div className={styles.words}>
          <h2 id="meeting-title">
            Record your meetings and Frapp writes the minutes
          </h2>
          <p className={words.say}>
            An officer hits Record on their phone. A few minutes after the
            meeting, Frapp has a draft of what got decided, and somebody reads
            it over before it&apos;s posted. The audio is deleted after that.
          </p>
        </div>
        <div className={styles.front}>
          <div className={styles.recording}>
            <p className={styles.caption}>During the meeting</p>
            <MeetingRecorder />
          </div>
          <div className={styles.afterward}>
            <p className={styles.caption}>The minutes Frapp wrote afterward</p>
            <div className={styles.screen} data-pipe="minutes">
              <p className={styles.back}>
                <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                Meetings
              </p>
              <h3>Weekly meeting</h3>
              <p className={styles.date}>Sunday, November 15, 2026</p>
              <p>
                Two places for formal, the Riverhouse and the hotel. The hotel
                has better parking but wants $1,200 more and a minimum on food.
                Tess called the Riverhouse and they will hold April 10 if the
                deposit is in by January 22, so whoever has the card should do
                that. Vote was 19 to 3 for the Riverhouse. Parking is tight
                there, so{" "}
                <mark data-pipe="buses-said">
                  Sam will get quotes on two buses and book them by February 12.
                </mark>
              </p>
              <p>
                The 5K. Nora has 200 people from last year&apos;s list and the
                city wants the route on a map by February 1. Ava asked if it can
                go past the library this time and nobody had an answer.{" "}
                <mark data-pipe="route-said">Nora will map it.</mark>
              </p>
            </div>
          </div>
        </div>
      </div>
      <Chairs />
      <p className={styles.attendance}>
        The attendance is saved with the meeting too. Two people were excused.
      </p>
    </Room>
  );
}
