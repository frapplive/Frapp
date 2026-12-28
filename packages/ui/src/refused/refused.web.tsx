import { webLook } from "../look/web";
import type { RefusedLook } from "./refused.look";
import type { RefusedProps } from "./refused.model";

const uiClass = webLook<RefusedLook>("refused");

/**
 * What was refused, under the code it is about. A labelled field says it in
 * its label's place (`Field`'s `wrong`). Its line is there before it says
 * anything, so nothing moves as it comes and goes (#8311).
 */
export function Refused({
  id,
  beside = false,
  children,
}: RefusedProps & {
  /** What the code's field points at. */
  id?: string;
  /** The words stand beside the house, not under it. */
  beside?: boolean;
}) {
  return (
    <p
      // On the page before what it says is, which is what gets it read out.
      role="alert"
      id={id}
      className={uiClass(
        "line",
        { at: beside ? undefined : "under" },
        beside ? "fr:min-h-lh" : "fr:-my-1 fr:min-h-lh",
      )}
    >
      {children}
    </p>
  );
}
