/** A line a page or a press says in place: how a write ended, or why it was not done. */
export type Line = { bad: boolean; words: string } | null;

/** The line drawn as a note: a refusal is an alert, read out at once; anything else a status. */
export function Notice({ line }: { line: Line }) {
  if (!line) return null;
  return (
    <p className={`note${line.bad ? " bad" : ""}`} role={line.bad ? "alert" : "status"}>
      {line.words}
    </p>
  );
}
