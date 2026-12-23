"use client";

import { usePicker, useSeen } from "./motion";

const FOLDERS = ["Bylaws", "Budget", "Recruitment", "House"];

/** Who can open each folder. `folders` are the indexes of the folders it covers. */
const AUDIENCES = [
  {
    name: "Everyone",
    note: "48 members can open it",
    count: 48,
    top: 100,
    folders: [0, 3],
  },
  { name: "Cabinet", note: "6 officers", count: 6, top: 306, folders: [1] },
  {
    name: "Recruitment committee",
    note: "5 members",
    count: 5,
    top: 460,
    folders: [2],
  },
];

/** A wire from each folder to the people who can open it, drawn at 1280 x 620. */
const WIRES = [
  "M 336 170 C 560 170, 600 120, 836 120",
  "M 336 250 C 560 250, 600 326, 836 326",
  "M 336 330 C 560 330, 600 480, 836 480",
  "M 336 410 C 560 410, 620 132, 836 132",
];

function People({ count }: { count: number }) {
  return (
    <span className="ppl" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/**
 * Folders and who can open them: the whole chapter, the officers, one
 * committee. The open folder's line and its audience light up.
 */
export function DocumentsScene({ narrow = false }: { narrow?: boolean }) {
  const [ref, run] = useSeen<HTMLDivElement>();
  const { index, pick } = usePicker(run, FOLDERS.length, 2800, "pick-folder");
  const folders = FOLDERS.map((f, n) => (
    <button
      key={f}
      type="button"
      className="fw"
      aria-pressed={n === index}
      onClick={() => pick(n)}
    >
      {f}
    </button>
  ));
  const audiences = AUDIENCES.map((a) => {
    const lit = a.folders.includes(index);
    return (
      <div
        key={a.name}
        className={lit ? "aud in" : "aud"}
        style={narrow ? undefined : { top: a.top }}
        aria-current={lit ? "true" : undefined}
      >
        <b>{a.name}</b>
        <span className="vl">{a.note}</span>
        <People count={a.count} />
      </div>
    );
  });

  if (narrow) {
    return (
      <div
        ref={ref}
        className={run ? "vz run docs-n" : "vz docs-n"}
        style={{ padding: 6 }}
      >
        <div className="folders">{folders}</div>
        <div className="vl" style={{ marginTop: 22 }}>
          Who can open it
        </div>
        {audiences}
      </div>
    );
  }
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div style={{ position: "absolute", left: 64, top: 130 }}>{folders}</div>
      <svg width="1280" height="620" viewBox="0 0 1280 620" aria-hidden="true">
        {WIRES.map((d) => (
          <path key={`f-${d}`} className="lf" d={d} />
        ))}
        {WIRES.map((d, n) => (
          <path
            key={d}
            className={n === index ? "ln in" : "ln"}
            pathLength={1}
            d={d}
          />
        ))}
      </svg>
      {audiences}
    </div>
  );
}
