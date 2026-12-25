import { tintFor } from "../building/people";
import { JOINED, SIGNED_UP } from "./chapters";
import {
  BY_NAME,
  CANDIDATES,
  chapterOf,
  emailOf,
  LISTS,
  OFFICERS,
  type List,
  type Shared,
} from "./school";
import styles from "./school-screen.module.css";

/** How much room the page has: a phone's window, or one of three widths beside the ticks. */
export type Space = "phone" | "tight" | "snug" | "wide";

const Face = ({ who }: { who: string }) => {
  const { back, front } = tintFor(who);
  return (
    <span
      className={styles.face}
      style={{ background: back, color: front }}
      aria-hidden="true"
    >
      {who}
    </span>
  );
};
const Mark = ({ mark }: { mark: string }) => (
  <abbr className={styles.mark} title={chapterOf(mark)}>
    {mark}
  </abbr>
);
const None = () => <span className={styles.none}>–</span>;
const More = ({ than, of }: { than: number; of: number }) =>
  of > than ? <p className={styles.more}>{of - than} more</p> : null;

/** A list's props: what is ticked, and the room there is for it. */
type Ticked = { pieces: Shared["pieces"]; space: Space };

function Chapters({ pieces, space }: Ticked) {
  const counts = pieces.includes("chapter_numbers");
  const table = space === "wide";
  const rows = BY_NAME.slice(
    0,
    { phone: 2, tight: 5, snug: 6, wide: 7 }[space],
  );
  return (
    <>
      {table ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Chapter</th>
              {counts ? (
                <>
                  <th scope="col" className={styles.end}>
                    Interested
                  </th>
                  <th scope="col" className={styles.end}>
                    Joined
                  </th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ mark, name, interested, joined }) => (
              <tr key={mark}>
                <td>
                  <span className={styles.who}>
                    <Mark mark={mark} />
                    <b>{name}</b>
                  </span>
                </td>
                {counts ? (
                  <>
                    <td className={styles.end}>{interested}</td>
                    <td className={styles.end}>{joined.length}</td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul>
          {rows.map(({ mark, name, interested, joined }) => (
            <li key={mark} className={styles.row}>
              <Mark mark={mark} />
              <div>
                <b>{name}</b>
                {counts ? (
                  <p>
                    {interested} interested · {joined.length} joined
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <More than={rows.length} of={BY_NAME.length} />
    </>
  );
}

/** The people in a list too short for all of them, with somebody who has joined a chapter first. */
const FIRST = [...CANDIDATES.slice(-1), ...CANDIDATES.slice(0, -1)];

function Candidates({ pieces, space }: Ticked) {
  const [emails, phones, joined, picks] = (
    ["emails", "phones", "joined", "picks"] as const
  ).map((piece) => pieces.includes(piece));
  const reach = emails || phones;
  if (space === "wide") {
    // The picks and anything else leave no room for the day.
    const crowded = picks && (reach || joined);
    const marks = crowded ? 2 : 3;
    return (
      <>
        <table className={`${styles.table} ${crowded ? styles.crowded : ""}`}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Class</th>
              {phones ? <th scope="col">Phone</th> : null}
              {joined ? <th scope="col">Joined</th> : null}
              {picks ? (
                <>
                  <th scope="col">Form</th>
                  <th scope="col">Chapters picked</th>
                </>
              ) : null}
              {crowded ? null : (
                <th scope="col" className={styles.end}>
                  Signed up
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {CANDIDATES.map((c) => (
              <tr key={c.initials}>
                <td>
                  <span className={styles.who}>
                    <Face who={c.initials} />
                    <span>
                      <b>{c.name}</b>
                      {emails ? <small>{emailOf(c)}</small> : null}
                    </span>
                  </span>
                </td>
                <td>{c.year}</td>
                {phones ? <td>{c.phone ?? <None />}</td> : null}
                {joined ? (
                  <td>{c.joined ? <Mark mark={c.joined} /> : <None />}</td>
                ) : null}
                {picks ? (
                  <>
                    <td>{c.form}</td>
                    <td>
                      {c.picked.slice(0, marks).map((mark) => (
                        <Mark key={mark} mark={mark} />
                      ))}
                      {c.picked.length > marks
                        ? `+${c.picked.length - marks}`
                        : ""}
                    </td>
                  </>
                ) : null}
                {crowded ? null : <td className={styles.end}>{c.on}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <More than={CANDIDATES.length} of={SIGNED_UP} />
      </>
    );
  }
  // Each one that takes more lines leaves room for fewer of them.
  const lines = Number(reach) + Number(picks);
  const rows = FIRST.slice(
    0,
    { phone: [2, 1, 1], tight: [6, 4, 3], snug: [6, 5, 4] }[space][lines],
  );
  return (
    <>
      <ul>
        {rows.map((c) => (
          <li key={c.initials} className={styles.row}>
            <Face who={c.initials} />
            <div>
              <b>{c.name}</b>
              <p>
                {c.year}
                {joined && c.joined ? ` · joined ${chapterOf(c.joined)}` : ""}
              </p>
              {reach ? (
                <p className={styles.reach}>
                  {emails ? <span>{emailOf(c)}</span> : null}
                  {phones && c.phone ? <span>{c.phone}</span> : null}
                </p>
              ) : null}
              {picks ? (
                <p>
                  {c.form}&apos;s form · {c.picked.map(chapterOf).join(", ")}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <More than={rows.length} of={SIGNED_UP} />
    </>
  );
}

function Officers({ space }: { space: Space }) {
  const rows = space === "phone" ? OFFICERS.slice(0, 2) : OFFICERS;
  return (
    <>
      <ul>
        {rows.map(({ name, initials, office }) => (
          <li key={initials} className={styles.row}>
            <Face who={initials} />
            <div>
              <b>{name}</b>
              <p>{office}</p>
            </div>
          </li>
        ))}
      </ul>
      <More than={rows.length} of={OFFICERS.length} />
    </>
  );
}

/** The page the school opens, with whatever the council has ticked. */
export function SchoolScreen({
  shared: { pieces, list },
  space,
  onList,
}: {
  shared: Shared;
  space: Space;
  onList: (list: List) => void;
}) {
  const lists = LISTS.filter((l) => pieces.includes(l.list));
  const numbers = pieces.includes("numbers");
  return (
    <>
      <div className={styles.header}>
        <span className={styles.council} aria-hidden="true">
          IC
        </span>
        <div>
          <h3>Interfraternity Council</h3>
          <p>Spring 2027 · shared by Jordan Reyes</p>
        </div>
      </div>
      <div className={styles.numbers}>
        {numbers ? (
          <>
            <p>
              <b>{SIGNED_UP}</b> signed up
            </p>
            <p>
              <b>{JOINED}</b> joined
            </p>
          </>
        ) : null}
        {lists.length > 1 ? (
          <div className={styles.lists}>
            {lists.map((l) => (
              <button
                key={l.list}
                type="button"
                aria-pressed={l.list === list}
                onClick={() => onList(l.list)}
              >
                {l.title}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {list === "chapters" ? (
        <Chapters pieces={pieces} space={space} />
      ) : list === "names" ? (
        <Candidates pieces={pieces} space={space} />
      ) : list === "officers" ? (
        <Officers space={space} />
      ) : numbers ? null : (
        <p className={styles.more}>Nothing to show yet</p>
      )}
    </>
  );
}
