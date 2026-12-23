import words from "../building/words.module.css";
import tasksNarrow from "./pictures/tasks-computer-narrow.webp";
import tasks from "./pictures/tasks-computer.webp";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { PipeLayer } from "./task-pipes";
import styles from "./tasks-room.module.css";
import { WallCalendar } from "./wall-calendar";

/** The office under the meeting room: a wall calendar, and a computer showing who has what. */
export function TasksRoom() {
  return (
    <Room name="tasks" className={styles.office} labelledBy="tasks-title">
      <PipeLayer room="tasks" />
      <div className={`${rooms.inside} ${styles.columns}`}>
        <div className={styles.words}>
          <h2 id="tasks-title">
            What people said they&apos;d do turns into tasks
          </h2>
          <p className={words.say}>
            When an officer posts the minutes, everybody who said they&apos;d do
            something gets a task for it. The date goes on their calendar, and
            your officers can see who&nbsp;has&nbsp;what.
          </p>
          <WallCalendar />
        </div>
        <div className={styles.monitor} data-pipe="monitor">
          <div className={styles.picture}>
            <picture>
              <source
                media="(max-width: 599px), (min-width: 900px) and (max-width: 1239px)"
                srcSet={tasksNarrow.src}
                width={tasksNarrow.width}
                height={tasksNarrow.height}
              />
              <img
                src={tasks.src}
                width={tasks.width}
                height={tasks.height}
                loading="lazy"
                alt="The whole chapter's tasks in Frapp on a computer. Nora has the 5K route, due February 1, and Sam has the buses, due February 12."
              />
            </picture>
            <span className={styles.route} data-pipe="route-task" />
            <span className={styles.buses} data-pipe="buses-task" />
          </div>
        </div>
      </div>
      <div className={styles.desk} aria-hidden="true" />
    </Room>
  );
}
