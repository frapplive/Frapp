"use client";

import {
  joinRequestName,
  useJoinRequests,
} from "@repo/hooks/use-join-requests";
import { CONTROL_WORDS, JOIN_REQUEST_WORDS as WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { tellAs } from "@repo/ui/web/toast";
import { ReadJoinRequestNotices } from "../shell/read-notices";

/**
 * Who asked to join the council, over its members, for whoever can answer
 * (#8757; Paul, 2026-12-28: on the first list, not under Invited): their
 * name and the school address they proved, Decline and Accept. Nothing while
 * nobody asks. The phone's is `apps/mobile/frapp/directory/asked-to-join.tsx`.
 */
export function AskedToJoin() {
  const asks = useJoinRequests(tellAs("Directory: asked to join"));
  if (asks.loading) return null;
  if (asks.failed) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={asks.error}
        onRetry={asks.retry}
        retrying={asks.retrying}
      />
    );
  }
  return (
    <>
      <ReadJoinRequestNotices shows={asks.shows} />
      {asks.count > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={WORDS.section}
            count={asks.count}
            action={
              asks.showAll ? (
                <LinkButton
                  label={asks.showAll.label}
                  track="asked-to-join: show all"
                  onClick={asks.showAll.open}
                />
              ) : undefined
            }
          />
          <Group aria-label={WORDS.section}>
            {asks.rows.map((row) => {
              const name = joinRequestName(row);
              return (
                <Row
                  key={row.id}
                  wrap
                  trailingFolds
                  title={name}
                  meta={row.name ? row.school_email : undefined}
                  trailing={
                    <span className="fr:flex fr:items-center fr:gap-2">
                      <Button
                        label={WORDS.decline}
                        says={`${WORDS.decline} ${name}`}
                        size="small"
                        pending={asks.answering(row)}
                        onClick={() => asks.decline(row)}
                      />
                      <Button
                        label={WORDS.accept}
                        says={`${WORDS.accept} ${name}`}
                        size="small"
                        pending={asks.answering(row)}
                        onClick={() => asks.accept(row)}
                      />
                    </span>
                  }
                />
              );
            })}
          </Group>
        </section>
      ) : null}
      <Dialog
        track="asked-to-join: decline"
        open={asks.declining !== null}
        onOpenChange={(open) => !open && asks.declining?.cancel()}
        title={asks.declining?.title ?? ""}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onClick={asks.declining?.cancel}
            />
            <Button
              label={WORDS.decline}
              variant="danger"
              onClick={asks.declining?.confirm}
            />
          </>
        }
      />
    </>
  );
}
