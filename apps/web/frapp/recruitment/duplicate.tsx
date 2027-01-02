"use client";

import type { ReactNode } from "react";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useMemberDisplayNames } from "@repo/hooks";
import { memberFace } from "@repo/hooks/member-face";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import type { RushProspectBodyProps } from "@repo/hooks/rush-prospect-pane";
import {
  useRushCompare,
  useRushDuplicate,
  type RushCompareProps,
} from "@repo/hooks/rush-duplicate";
import { useAddress } from "../shell/use-address";
import { Button } from "@repo/ui/web/button";
import { CompareTable } from "@repo/ui/web/compare-table";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { failed } from "./failed";
import { PressedTask } from "@repo/ui/web/task-card";

/**
 * "Possible duplicate" on a prospect's page (#5985): someone added
 * by hand and a sign-up of the same name, on both of their pages, with
 * Compare for a role that adds prospects. Pipedrive and HubSpot ask the same
 * way: say it on the record, then show the two side by side before a merge.
 */
export function DuplicateCard({
  stages,
  ...props
}: Omit<RushProspectBodyProps, "viewerName">) {
  const duplicate = useRushDuplicate(props);
  if (!duplicate) return null;
  const { lead, note, canCompare, compare } = duplicate;
  return (
    <>
      <PressedTask
        track="prospect: possible duplicate"
        icon={"possibleDuplicate"}
        title={lead}
        line={note}
        take={
          canCompare
            ? {
                word: WORDS.compare,
                label: `${WORDS.compare}, ${lead}`,
                track: "prospect: compare",
                unmet: null,
                pending: false,
                onPress: compare,
              }
            : null
        }
        onOpen={canCompare ? compare : undefined}
      />
      {canCompare && duplicate.comparing ? (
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
  const faces = useMemberDisplayNames();
  const { replace } = useAddress();
  const compare = useRushCompare({
    ...props,
    onOpen: (id) => replace({ [WEB_ADDRESS_PARAMS.rush.prospect]: id }),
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
        words={WORDS}
        faceOf={({ id, name }) => memberFace(faces, id, name)}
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
              label={WORDS.differentPeople}
              pending={compare.different.pending}
              onClick={compare.different.run}
            />
            <Button
              label={WORDS.merge}
              variant="main"
              unmet={compare.merge.unmet}
              pending={compare.merge.pending}
              onClick={compare.merge.run}
            />
          </>
        )
      }
    >
      {body}
    </Dialog>
  );
}
