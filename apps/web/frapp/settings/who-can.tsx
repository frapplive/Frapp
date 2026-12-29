"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useCallback } from "react";
import {
  WHO_CAN_WORDS,
  permissionToggleFailed,
  useWhoCan,
  type WhoCanRow,
} from "@repo/hooks";
import { WHO_CAN_FOOTNOTE, WHO_CAN_ROLES_FOOTNOTE } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { ViewOnly } from "@repo/ui/web/locked";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { errorToast } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";
import { SectionSkeleton } from "./section-skeleton";

/**
 * Who can on a feature page (3F7, #7449; R12Chapter): one row per
 * permission of the tab's module, in the registry's words, showing who
 * holds it ("Exec board, Officers and chairs"), and opening that
 * permission's view in the window, its tiers as switches and the roles set
 * apart from their tier. The model is `useWhoCan` (`@repo/hooks`), which
 * the phone's `who-can.tsx` draws too.
 */
function useWhoCanHere() {
  const onError = useCallback(
    (holder: { name: string }, error: unknown) =>
      errorToast({
        line: failureLine(error, permissionToggleFailed(holder)),
        track: "who-can: permission toggle failed",
      }),
    [],
  );
  return useWhoCan(onError);
}

/** The rows here are the full height, with no line under their title. */
const ROW = { meta: false } as const;

/** A tab's last section: in one column it comes after the tools too. */
export function WhoCanGroup({
  moduleKey,
  onOpen,
}: {
  moduleKey: string;
  onOpen: (row: WhoCanRow) => void;
}) {
  const whoCan = useWhoCanHere();
  const rows = whoCan.rowsFor(moduleKey);
  if (rows.length === 0) return null;
  return (
    <section className="fr:order-last fr:flex fr:flex-col fr:gap-1 fr:@two-up:order-none">
      <SectionHeader title={WHO_CAN_WORDS.heading} />
      {whoCan.failed ? (
        <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />
      ) : (
        <Group>
          {rows.map((row) => (
            <Row
              key={row.permission}
              title={row.label}
              onOpen={() => onOpen(row)}
              value={row.value}
            />
          ))}
        </Group>
      )}
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {WHO_CAN_FOOTNOTE}
      </p>
    </section>
  );
}

/**
 * One permission's view: the chapter's tiers as switches, then the roles
 * that hold it apart from their tier, each with a way to take it away, and
 * Add a role. Saved the moment a switch flips; what the rank rules (#4071)
 * would refuse is held, with the reason.
 */
export function PermissionView({ row }: { row: WhoCanRow }) {
  const whoCan = useWhoCanHere();
  if (whoCan.failed) {
    return <ErrorCard title={WHO_CAN_WORDS.failed} onRetry={whoCan.retry} />;
  }
  if (whoCan.loading) {
    return (
      <Skeleton label={WHO_CAN_WORDS.loading}>
        <TwoColumns
          first={<SectionSkeleton row={ROW} />}
          side={<SectionSkeleton row={ROW} />}
        />
      </Skeleton>
    );
  }
  const view = whoCan.viewOf(row.permission);
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {row.description}
      </p>
      <TwoColumns
        first={
          <section className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader
              title={view.tierHeading}
              action={
                view.canEdit ? undefined : (
                  <ViewOnly why={WHO_CAN_WORDS.cantChange} />
                )
              }
            />
            <Group>
              {view.tiers.map(({ tier, held, reason, pending }) => (
                <Row
                  key={tier.id}
                  title={tier.name}
                  trailing={
                    <Switch
                      track="who-can: tier name"
                      label={tier.name}
                      checked={held}
                      locked={view.canEdit ? reason : true}
                      disabled={pending}
                      onCheckedChange={() => view.setTier(tier, held)}
                    />
                  }
                />
              ))}
            </Group>
            <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
              {WHO_CAN_FOOTNOTE}
            </p>
          </section>
        }
        side={
          view.rolesApart.length > 0 ||
          (view.canEdit && view.addable.length > 0) ? (
            <section className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader
                title={WHO_CAN_WORDS.rolesApart}
                action={
                  view.canEdit && view.addable.length > 0 ? (
                    <Picker<string>
                      value={null}
                      placeholder={WHO_CAN_WORDS.addRole}
                      label={WHO_CAN_WORDS.addRole}
                      align="end"
                      options={view.addable.map((role) => ({
                        value: role.id,
                        label: role.name,
                      }))}
                      onChange={(id) => {
                        const role = view.addable.find(
                          (each) => each.id === id,
                        );
                        if (role) view.add(role);
                      }}
                    />
                  ) : undefined
                }
              />
              {view.rolesApart.length > 0 ? (
                <Group>
                  {view.rolesApart.map(({ role, kept, removable, pending }) => (
                    <Row
                      key={role.id}
                      title={role.name}
                      meta={kept ? view.keptNote : undefined}
                      trailing={
                        removable ? (
                          <IconButton
                            symbol="close"
                            track="who-can: take away"
                            label={WHO_CAN_WORDS.takeAway(role.name)}
                            disabled={pending}
                            onClick={() => view.takeAway(role)}
                          />
                        ) : undefined
                      }
                    />
                  ))}
                </Group>
              ) : null}
              <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
                {WHO_CAN_ROLES_FOOTNOTE}
              </p>
            </section>
          ) : null
        }
      />
    </div>
  );
}
