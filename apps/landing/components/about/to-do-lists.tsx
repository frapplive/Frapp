import { YOU } from "../building/people";
import { Room } from "../building/room";
import { WithAMug } from "./sitters";
import styles from "./to-do-lists.module.css";

const YEARS = [
  {
    year: "This year",
    jobs: [
      "Find last year's minutes",
      "Ask who has the key",
      "Chase the waivers",
      "Retype the roster",
      "Find the bus quote",
      "Make the calendar again",
      "Text everyone about dinner",
      "Teach the new officers",
      "Plan formal",
      "Give the toast",
    ],
  },
  {
    year: "Next year",
    jobs: [
      "Book the bus",
      "Order dinner",
      "Teach the new officers",
      "Plan formal",
      "Give the toast",
    ],
  },
  { year: "The year after", jobs: ["Plan formal", "Give the toast"] },
];

/** The rod a list hangs from. On a phone, one string goes over a nail. */
function Rod() {
  return (
    <div className={styles.rod} aria-hidden="true">
      <svg
        className={styles.string}
        viewBox="0 0 100 30"
        preserveAspectRatio="none"
      >
        <path
          d="M0 30 50 4 100 30"
          fill="none"
          stroke="#2c0f1a"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** You in an armchair, with nothing left to do. */
function Armchair({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 330" aria-hidden="true">
      <ellipse cx="150" cy="318" rx="140" ry="11" opacity=".3" />
      <path d="M46 300l-8 18h16l6-18ZM254 300l8 18h-16l-6-18Z" fill="#b07a4a" />
      <path
        d="M42 150C42 74 84 52 150 52S258 74 258 150V268H42Z"
        fill="#5f8260"
      />
      <path
        d="M62 150C62 92 96 72 150 72S238 92 238 150V240H62Z"
        fill="#749770"
      />
      <path
        d="M150 72V240M106 82V240M194 82V240"
        stroke="#5f8260"
        strokeWidth="2.5"
      />
      <path d="M54 250H246V304H54Z" fill="#4f6e4e" />
      <path
        d="M54 240q0-12 12-12H234q12 0 12 12v12q0 8-8 8H62q-8 0-8-8Z"
        fill="#86a77f"
      />
      <path d="M58 238q2-8 10-8H232q8 0 10 8Z" fill="#a9c59f" />
      <g transform="translate(150 303.8) scale(1.02)">
        <WithAMug who={YOU} />
      </g>
      <path
        d="M16 196q0-26 26-26t26 26v108H26q-10 0-10-12ZM284 196q0-26-26-26t-26 26v108h42q10 0 10-12Z"
        fill="#698d67"
      />
      <path
        d="M16 196q0-26 26-26t26 26M284 196q0-26-26-26t-26 26"
        fill="none"
        stroke="#a3bf99"
        strokeWidth="3"
      />
    </svg>
  );
}

/** Three years of to-do lists on a wall, each shorter than the one before. */
export function ToDoLists() {
  return (
    <Room className={styles.wall} labelledBy="less-work">
      <div className={styles.inside}>
        <h2 id="less-work">
          Running a chapter should take less work every year
        </h2>
        <div className={styles.years}>
          {YEARS.map(({ year, jobs }) => (
            <div key={year} className={styles.year}>
              <Rod />
              <div className={styles.paper}>
                <h3>{year}</h3>
                <ul>
                  {jobs.map((job) => (
                    <li key={job}>{job}</li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
        <Armchair className={styles.armchair} />
      </div>
    </Room>
  );
}
