"use client";

import { Fragment, type ReactNode } from "react";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useMemberDisplayNames } from "@repo/hooks";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectThreadProps } from "@repo/hooks/rush-prospect-pane";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareCell,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { replaceAddress } from "@/lib/address/address";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Face } from "../ui/face";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { failed } from "./failed";
import { WarnStrip } from "./warn-strip";

/**
 * "Possible duplicate" on top of a prospect's thread (#5985): someone added
 * by hand and a sign-up of the same name, on both of their pages, with
 * Compare for a role that adds prospects. Pipedrive and HubSpot ask the same
 * way: say it on the record, then show the two side by side before a merge.
 */
export function DuplicateStrip({
  stages,
  ...props
}: Omit<RushProspectThreadProps, "viewerName">) {
  const duplicate = useRushDuplicate(props);
  if (!duplicate) return null;
  return (
    <>
      <WarnStrip
        symbol={<S.possibleDuplicate />}
        lead={duplicate.lead}
        note={duplicate.note}
        action={
          duplicate.canCompare ? (
            <Button size="small" onClick={duplicate.compare}>
              {WORDS.compare}
            </Button>
          ) : null
        }
      />
      {duplicate.canCompare && duplicate.comparing ? (
        <CompareDialog
          pair={duplicate.pair}
          openId={props.candidate.id}
          stages={stages}
          access={props.access}
          viewerId={props.viewerId}
          today={props.today}
          onClose={duplicate.close}
        />
      ) : null}
    </>
  );
}

/**
 * The two side by side: what each holds, with what merging drops crossed
 * out, then Different people or Merge (`useRushCompare`).
 */
function CompareDialog(props: RushCompareProps) {
  const compare = useRushCompare({
    ...props,
    onOpen: (id) => replaceAddress({ [WEB_ADDRESS_PARAMS.rush.prospect]: id }),
    failed,
  });
  const { pair, onClose } = props;
  const busy = compare.merge.pending || compare.different.pending;

  let body: ReactNode;
  if (compare.error !== null) {
    body = (
      <ErrorCard
        title={WORDS.cantLoadCompare}
        error={compare.error}
        onRetry={compare.retry}
      />
    );
  } else if (compare.rows === null) {
    body = (
      <Skeleton label={WORDS.loadingCompare}>
        <SkeletonRow />
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  } else {
    body = (
      <table className="fr:w-full fr:table-fixed fr:border-collapse fr:text-left fr:text-label">
        <thead>
          <tr className="fr:align-top">
            <td className="fr:w-time-column" />
            <Head name={pair.form.display_name} line={compare.heads.form} />
            <Head name={pair.added.display_name} line={compare.heads.added} />
          </tr>
        </thead>
        <tbody>
          {compare.rows.map((row) => (
            <tr key={row.key} className="fr:border-t fr:border-line">
              <th
                scope="row"
                className="fr:py-2.5 fr:text-meta fr:font-regular fr:text-text-muted"
              >
                {row.label}
              </th>
              <Cell cell={row.form} />
              <Cell cell={row.added} />
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={WORDS.samePerson}
      size="wide"
      busy={busy}
      actions={
        compare.rows === null ? (
          <DialogCancel />
        ) : (
          <>
            <span className="fr:mr-auto fr:self-center fr:text-meta fr:text-text-muted">
              {WORDS.mergeLine}
            </span>
            <DialogCancel />
            <Button
              pending={compare.different.pending}
              onClick={compare.different.run}
            >
              {WORDS.differentPeople}
            </Button>
            <Button
              variant="main"
              unmet={compare.merge.unmet}
              pending={compare.merge.pending}
              onClick={compare.merge.run}
            >
              {WORDS.merge}
            </Button>
          </>
        )
      }
    >
      {body}
    </Dialog>
  );
}

/** One prospect at the head of their column: the face, the name, since when. */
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
