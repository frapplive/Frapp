import type { ReactNode } from "react";

import { Link } from "../link.js";

interface RowProps {
  title: ReactNode;
  /** The quieter second line. */
  detail?: ReactNode;
  /** What leads the row: a status mark, an icon. */
  mark?: ReactNode;
  /** What ends it: a count, a button. */
  end?: ReactNode;
  /** Where the whole row goes. A row with a button at its end has no address of its own. */
  to?: string;
  /** Its anchor, so a link elsewhere can land on it (`/health/access#gaps-connector-sentry`). */
  id?: string;
}

/** One row of a raised group. */
export function Row({ title, detail, mark, end, to, id }: RowProps) {
  const inner = (
    <>
      {mark}
      <span className="bx">
        <span className="tt el">{title}</span>
        {detail ? <span className="mt el">{detail}</span> : null}
      </span>
      {end}
    </>
  );
  return to === undefined ? (
    <div className="r" id={id}>
      {inner}
    </div>
  ) : (
    <Link to={to} className="r" id={id}>
      {inner}
    </Link>
  );
}
