import { Fragment } from "react";
import { Face } from "../face/face.web";
import { webLook } from "../look/web";
import type { CompareTableLook } from "./compare-table.look";
import {
  compareCellDrawn,
  type CompareCell,
  type CompareTableProps,
} from "./compare-table.model";

const uiClass = webLook<CompareTableLook>("compare-table");

/**
 * Two records that may be one person, side by side: what each holds, with
 * what merging drops crossed out.
 */
export function CompareTable({
  heads,
  rows,
  words,
  faceOf,
}: CompareTableProps) {
  return (
    <table className="fr:w-full fr:table-fixed fr:border-collapse fr:text-left">
      <thead>
        <tr className="fr:align-top">
          <td className="fr:w-time-column" />
          {heads.map((head, at) => (
            <Head key={at} {...head} />
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="fr:border-t fr:border-line">
            <th scope="row" className={uiClass("label", {}, "fr:py-2.5")}>
              {row.label}
            </th>
            {row.cells.map((cell, at) => (
              <Cell key={at} cell={cell} words={words} faceOf={faceOf} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One person at the head of their column: the face, the name, since when. */
function Head({ name, line }: CompareTableProps["heads"][number]) {
  return (
    <th scope="col" className="fr:pb-3 fr:pl-3 fr:font-regular">
      <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-2.5 fr:gap-y-1.5">
        <Face size="medium" name={name} />
        <span className="fr:min-w-0">
          <span className={uiClass("name", {}, "fr:block fr:break-words")}>
            {name}
          </span>
          <span className={uiClass("line", {}, "fr:block")}>{line}</span>
        </span>
      </span>
    </th>
  );
}

function Cell({
  cell,
  words,
  faceOf,
}: { cell: CompareCell } & Pick<CompareTableProps, "words" | "faceOf">) {
  const { text, member, more } = cell;
  const { value, pieces, dropped } = compareCellDrawn(cell);
  return (
    <td className="fr:py-2.5 fr:pl-3">
      <span className="fr:flex fr:items-center fr:gap-2">
        {member ? <Face size="small" {...faceOf(member)} /> : null}
        <span
          className={uiClass(
            "value",
            { value },
            "fr:line-clamp-3 fr:shrink fr:break-words",
          )}
        >
          {text === null
            ? words.none
            : pieces.map((piece, at) => (
                <Fragment key={at}>
                  {at > 0 ? <wbr /> : null}
                  {piece}
                </Fragment>
              ))}
          {dropped ? (
            <span className="fr:sr-only">{`, ${words.notKept}`}</span>
          ) : null}
        </span>
        {more ? (
          <span className={uiClass("line", {}, "fr:self-end")}>
            {words.moreNotes(more)}
          </span>
        ) : null}
      </span>
    </td>
  );
}
