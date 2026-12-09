import type { PressChip as Chip } from "../routes.js";
import { Link } from "../link.js";
import { StatusMark } from "./status-mark.js";

/**
 * What came of a press (#7182), in the button's place: a status mark and the server's one line, opening its row on Work or
 * its agent. It stays until the work ends, so nobody presses twice to find out whether the first press did anything.
 */
export function PressChip({ chip }: { chip: Chip }) {
  const inner = (
    <>
      <StatusMark symbol={chip.symbol} word={chip.words} />
      <span className="el">{chip.words}</span>
    </>
  );
  return chip.href ? (
    <Link to={chip.href} className="chip press" title={chip.words}>
      {inner}
    </Link>
  ) : (
    <span className="chip press" title={chip.words} role="status">
      {inner}
    </span>
  );
}
