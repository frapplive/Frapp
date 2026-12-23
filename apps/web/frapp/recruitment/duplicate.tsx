"use client";

import type { ReactNode } from "react";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectThreadProps } from "@repo/hooks/rush-prospect-pane";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { replaceAddress } from "@/lib/address/address";
import { Button } from "../ui/button";
import { Dialog, DialogCancel } from "../ui/dialog";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { CompareTable } from "./compare-table";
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
      <CompareTable
        heads={[
          { name: pair.form.display_name, line: compare.heads.form },
          { name: pair.added.display_name, line: compare.heads.added },
        ]}
        rows={compare.rows.map((row) => ({
          key: row.key,
          label: row.label,
          cells: [row.form, row.added],
        }))}
      />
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
