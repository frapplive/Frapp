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

/** How much room the page has: a phone's window, or one of four widths beside the ticks. */
export type Space = "phone" | "tight" | "snug" | "wide" | "widest";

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
const More = ({ than, of }: { than: number; of: number }) => (
  <p className={styles.more}>{of - than} more</p>
);

function Chapters({ parts, space }: { parts: Shared["parts"]; space: Space }) {
  const counts = parts.has("counts");
  const table = space === "wide" || space === "widest";
  const rows = BY_NAME.slice(0, space === "phone" ? 2 : table ? 7 : 6);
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

function Candidates({
  parts,
  space,
}: {
  parts: Shared["parts"];
  space: Space;
}) {
  const [emails, phones, joined, picks] = (
    ["emails", "phones", "joined", "picks"] as const
  ).map((part) => parts.has(part));
  const everything = phones && joined && picks;
  const table = space === "widest" || (space === "wide" && !everything);
  if (table) {
    const marks = everything ? 2 : 3;
    return (
      <>
        <table
          className={`${styles.table} ${everything ? styles.everything : ""}`}
        >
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
              {everything ? null : (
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
                    <td>
                      {c.form}
                      {c.moreForms ? ` +${c.moreForms}` : ""}
                    </td>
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
                {everything ? null : <td className={styles.end}>{c.on}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <More than={CANDIDATES.length} of={SIGNED_UP} />
      </>
    );
  }
  const reach = emails || phones;
  // Each one that takes more lines leaves room for fewer of them.
  const most =
    space === "tight" && reach && picks
      ? 2
      : !reach && !picks
        ? 6
        : space === "tight"
          ? 3
          : 4;
  // A phone leads with somebody who has joined, so that tick changes something.
  const rows =
    space === "phone"
      ? [CANDIDATES[4]!, CANDIDATES[0]!].slice(0, most < 6 ? 1 : 2)
      : CANDIDATES.slice(0, most);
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
                  {c.form}&apos;s form
                  {c.moreForms ? ` +${c.moreForms}` : ""} ·{" "}
                  {c.picked.map(chapterOf).join(", ")}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {space === "phone" && picks ? null : (
        <More than={rows.length} of={SIGNED_UP} />
      )}
    </>
  );
}

const Officers = ({ space }: { space: Space }) => (
  <ul>
    {OFFICERS.slice(0, space === "phone" ? 2 : undefined).map(
      ({ name, initials, office }) => (
        <li key={initials} className={styles.row}>
          <Face who={initials} />
          <div>
            <b>{name}</b>
            <p>{office}</p>
          </div>
        </li>
      ),
    )}
  </ul>
);

/** The page the school opens, with whatever the council has ticked. */
export function SchoolScreen({
  shared: { parts, list },
  space,
  onList,
}: {
  shared: Shared;
  space: Space;
  onList: (list: List) => void;
}) {
  const lists = LISTS.filter((l) => parts.has(l.list));
  const numbers = parts.has("signups");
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
        {list ? (
          <span className={styles.download} aria-hidden="true">
            Download
          </span>
        ) : null}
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
        <Chapters parts={parts} space={space} />
      ) : list === "names" ? (
        <Candidates parts={parts} space={space} />
      ) : list === "officers" ? (
        <Officers space={space} />
      ) : numbers ? null : (
        <p className={styles.more}>Nothing to show yet</p>
      )}
    </>
  );
}
