import { NEW_MESSAGES_DIVIDER_LABEL } from "@repo/hooks/new-messages";
import { MESSAGE_WORDS } from "@repo/validation";
import { webLook } from "../look/web";
import type { DayLineLook } from "./day-line.look";

const uiClass = webLook<DayLineLook>("day-line");

/** The day the messages under it were sent. */
export function DayLine({ label }: { label: string }) {
  return (
    <div className={uiClass("row")}>
      <span className={uiClass("rule")} />
      <span className={uiClass("words")}>{label}</span>
      <span className={uiClass("rule")} />
    </div>
  );
}

/** Over the first message the reader hasn't read (R6Chat). */
export function NewLine() {
  const picks = { says: "new" } as const;
  return (
    <div
      role="separator"
      aria-label={NEW_MESSAGES_DIVIDER_LABEL}
      className={uiClass("row")}
    >
      <span className={uiClass("rule", picks)} />
      <span className={uiClass("words", picks)}>
        {MESSAGE_WORDS.newDivider}
      </span>
      <span className={uiClass("rule", picks)} />
    </div>
  );
}

/** The day of the messages going by. A label: its list says and places it. */
export function DayFloat({ label }: { label: string }) {
  return (
    <div className={uiClass("float")}>
      <span className={uiClass("words", {}, "fr:whitespace-nowrap")}>
        {label}
      </span>
    </div>
  );
}
