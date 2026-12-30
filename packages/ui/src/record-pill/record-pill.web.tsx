"use client";

import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { useWordsOn } from "../message-words/words-on";
import { Symbol } from "../symbol/symbol.web";
import type { RecordPillLook } from "./record-pill.look";
import { factSaid, titleSaid, type RecordPillProps } from "./record-pill.model";
import { Link } from "../page-move/page-move.web";

const uiClass = webLook<RecordPillLook>("record-pill");
const PLACE_CLASS =
  "fr:rounded-chip fr:box-decoration-clone fr:px-1.5 fr:py-0.5";
const LINK_CLASS = `${PLACE_CLASS} fr:no-underline ${FOCUS_CLASS}`;

/** A linked record in a message's words. A press goes to it. */
export function RecordPill({
  href,
  ...record
}: RecordPillProps & { href?: string }) {
  const { symbol, title, facts = [], quiet } = record;
  const { fill } = useWordsOn();
  const picks = { fill, ink: quiet ? "quiet" : undefined } as const;
  const said = (
    <>
      <Symbol
        name={symbol}
        size="small"
        className="fr:mr-1 fr:inline fr:align-text-bottom"
      />
      {titleSaid(title, href !== undefined)}
      {facts.map(({ says, late }) => (
        <span
          key={says}
          className={uiClass("fact", { ink: late ? "late" : undefined })}
        >
          {factSaid(says)}
        </span>
      ))}
    </>
  );
  return href === undefined ? (
    <span className={uiClass("frame", picks, PLACE_CLASS)}>{said}</span>
  ) : (
    <Link href={href} className={uiClass("frame", picks, LINK_CLASS)}>
      {said}
    </Link>
  );
}
