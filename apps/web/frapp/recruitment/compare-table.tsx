"use client";

import { Fragment } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import type { RushCompareCell } from "@repo/hooks/rush-duplicate";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";

/**
 * Two records that may be one person, side by side: what each holds, with
 * what merging drops crossed out. A chapter's Compare (`duplicate.tsx`) and
 * a council's (`council/recruitment-dialogs.tsx`) draw it.
 */
export function CompareTable({
  heads,
  rows,
}: {
  heads: readonly { name: string; line: string }[];
  rows: readonly {
    key: string;
    label: string;
    cells: readonly RushCompareCell[];
  }[];
}) {
  return (
    <table className="fr:w-full fr:table-fixed fr:border-collapse fr:text-left fr:text-label">
      <thead>
        <tr className="fr:align-top">
          <td className="fr:w-time-column" />
          {heads.map((head, index) => (
            <Head key={index} {...head} />
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="fr:border-t fr:border-line">
            <th
              scope="row"
              className="fr:py-2.5 fr:text-meta fr:font-regular fr:text-text-muted"
            >
              {row.label}
            </th>
            {row.cells.map((cell, index) => (
              <Cell key={index} cell={cell} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One person at the head of their column: the face, the name, since when. */
function Head({ name, line }: { name: string; line: string }) {
  return (
    <th scope="col" className="fr:pb-3 fr:pl-3 fr:font-regular">
      <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-2.5 fr:gap-y-1.5">
        <Face size="medium" name={name} />
        <span className="fr:min-w-0">
          <span className="fr:block fr:font-semibold fr:break-words fr:text-text">
            {name}
          </span>
          <span className="fr:block fr:text-meta fr:text-text-muted">
            {line}
          </span>
        </span>
      </span>
    </th>
  );
}

function Cell({ cell }: { cell: RushCompareCell }) {
  const faces = useMemberDisplayNames();
  const { text, member } = cell;
  return (
    <td className="fr:py-2.5 fr:pl-3">
      {text === null ? (
        <span className="fr:text-text-faint">{WORDS.none}</span>
      ) : (
        <span className="fr:flex fr:items-center fr:gap-2">
          {member ? (
            <Face
              size="small"
              name={member.name}
              src={faces.avatarFor(member.id)}
              tint={faces.avatarTintFor(member.id)}
            />
          ) : null}
          <span
            className={cn(
              "fr:line-clamp-3 fr:min-w-0 fr:break-words",
              cell.kept ? "fr:text-text" : "fr:text-text-faint",
            )}
          >
            {cell.kept ? (
              <Breakable text={text} />
            ) : (
              <>
                <s>{text}</s>
                <span className="fr:sr-only">{`, ${WORDS.notKept}`}</span>
              </>
            )}
          </span>
          {cell.more ? (
            <span className="fr:shrink-0 fr:self-end fr:text-meta fr:text-text-muted">
              {WORDS.moreNotes(cell.more)}
            </span>
          ) : null}
        </span>
      )}
    </td>
  );
}

/** Words that may wrap after an @, so a narrow column never splits one. */
function Breakable({ text }: { text: string }) {
  return text.split("@").map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? (
        <>
          @<wbr />
        </>
      ) : null}
      {part}
    </Fragment>
  ));
}
