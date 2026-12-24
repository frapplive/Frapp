import styles from "./wall-calendar.module.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** January 2027 starts on a Friday. */
const BLANKS = 5;
const DAYS = 31;
const DEPOSIT_DUE = 22;
const WRITTEN_IN: Record<number, string> = {
  10: "Dinner",
  17: "Meeting",
  21: "Kickoff",
  [DEPOSIT_DUE]: "Deposit",
  24: "Meeting",
  30: "Day of service",
};

/** The paper calendar on the office wall, with the deposit's date circled. */
export function WallCalendar() {
  return (
    <div
      className={styles.calendar}
      role="img"
      aria-label="A January wall calendar with the deposit circled on Friday the 22nd"
    >
      <h3>January</h3>
      <div className={styles.grid}>
        {WEEKDAYS.map((day) => (
          <i key={day}>{day}</i>
        ))}
        {Array.from({ length: BLANKS }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: DAYS }, (_, i) => i + 1).map((day) => (
          <span
            key={day}
            className={day === DEPOSIT_DUE ? styles.circled : undefined}
          >
            <b>{day}</b>
            {WRITTEN_IN[day]}
          </span>
        ))}
      </div>
    </div>
  );
}
