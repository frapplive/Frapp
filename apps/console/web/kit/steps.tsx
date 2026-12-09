import { Link } from "react-router";

import { StatusMark } from "./status-mark.js";

/**
 * A setup's numbered steps (#7405), each a link to its own screen, so the browser's Back steps back: the one shown is
 * marked current, and one done shows a tick. The one rule for Starting agents' setup and Health's key dialogs alike.
 */
export function Steps({ names, step, done, hrefOf, state }: { names: readonly string[]; step: number; done: (at: number) => boolean; hrefOf: (at: number) => string; state?: unknown }) {
  return (
    <ol className="stp" aria-label="Steps">
      {names.map((name, index) => {
        const at = index + 1;
        const here = at === step;
        return (
          <li key={name}>
            <Link to={hrefOf(at)} replace state={state} className={here ? "on" : done(at) ? "dn" : undefined} aria-current={here ? "step" : undefined}>
              {done(at) && !here ? (
                <StatusMark symbol="ok" word="Done" />
              ) : (
                <span className="n" aria-hidden="true">
                  {at}
                </span>
              )}
              <span className="el">{name}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
