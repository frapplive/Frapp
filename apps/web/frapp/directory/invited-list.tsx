"use client";

import {
  DIRECTORY_WORDS as WORDS,
  invitedRowLine,
  invitedRowStatus,
  invitedRowTitle,
  invitedRowWord,
  type Directory,
  type InvitedRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useInvitedList } from "@repo/hooks/invited-list";
import {
  joinRequestName,
  useJoinRequests,
} from "@repo/hooks/use-join-requests";
import { JOIN_REQUEST_WORDS, mintJoinUrl } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ContextMenu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import { copyText } from "@repo/ui/web/copy";
import { ReadJoinRequestNotices } from "../shell/read-notices";

/**
 * Who has not joined yet (R15Directory; Paul, 2026-11-30, 2:38 PM: "In
 * Directory, as an Invited list"), for people who can invite: Waiting, then
 * who joined or ran out in the last 14 days (`GET /v1/invites/invited`).
 * A council's has who asked to join it over them (#8757).
 * Waiting, joined and ran out are symbols, the word on hover. What a row's
 * menu does is the phone's too (`@repo/hooks/invited-list`).
 */
export function InvitedList({
  dir,
  onInvite,
}: {
  dir: Directory;
  /** Opens the invite, for someone who may invite. */
  onInvite?: () => void;
}) {
  const { invited } = dir;
  const asks = useJoinRequests(tellAs("Invited list: asked to join"));
  const list = useInvitedList({
    toast: tellAs("Invited list"),
    failedLine: (title, error) => `${title}. ${errorCopy(error)}`,
    copyLink: (row) => {
      let link: string;
      try {
        link = mintJoinUrl(window.location.origin, row.token);
      } catch {
        errorToast({ line: WORDS.copyLinkFailed });
        return;
      }
      copyText(
        link,
        WORDS.linkCopied,
        "Copy invite link",
        WORDS.copyLinkFailed,
      );
    },
  });

  if (invited.status === "error") {
    return (
      <ErrorCard
        title={WORDS.cantLoadInvited}
        error={invited.error}
        onRetry={invited.retry}
      />
    );
  }
  if (invited.status === "loading" || asks.loading) {
    return (
      <Skeleton label={WORDS.loading} className="fr:flex fr:flex-col fr:gap-2">
        <SkeletonHeading />
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" width="long" />
        </Group>
      </Skeleton>
    );
  }
  if (
    !asks.failed &&
    asks.rows.length + invited.waiting.length + invited.recent.length === 0
  ) {
    return (
      <>
        <ReadJoinRequestNotices />
        <EmptyPlace place="invites" onAdd={onInvite} />
      </>
    );
  }

  const entriesOf = (row: InvitedRow): MenuEntry[] =>
    list.actionsOf(row).map(({ action, ...entry }) => ({
      ...entry,
      icon: ICONS[action],
    }));

  const section = (title: string, rows: readonly InvitedRow[]) =>
    rows.length > 0 ? (
      <section className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={title} count={rows.length} />
        <Group aria-label={title}>
          {rows.map((row, index) => {
            const name = invitedRowTitle(row);
            const entries = entriesOf(row);
            const status = invitedRowStatus(row);
            const line = (
              <Row
                title={name}
                meta={invitedRowLine(row, dir.viewerId)}
                trailing={
                  <span className="fr:flex fr:items-center fr:gap-1">
                    <StatusSymbol status={status} word={invitedRowWord(row)} />
                    <MoreMenu
                      size="small"
                      label={WORDS.inviteActions(name)}
                      entries={entries}
                    />
                  </span>
                }
              />
            );
            // A joined row has nothing left to do, so it has no menu.
            return entries.length > 0 ? (
              <ContextMenu
                key={`${row.id}:${index}`}
                entries={entries}
                label={WORDS.inviteActions(name)}
              >
                <div>{line}</div>
              </ContextMenu>
            ) : (
              <div key={`${row.id}:${index}`}>{line}</div>
            );
          })}
        </Group>
      </section>
    ) : null;

  return (
    <>
      {asks.failed ? (
        <ErrorCard
          title={JOIN_REQUEST_WORDS.loadFailed}
          error={asks.error}
          onRetry={asks.retry}
          retrying={asks.retrying}
        />
      ) : (
        <ReadJoinRequestNotices />
      )}
      {asks.rows.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={JOIN_REQUEST_WORDS.section}
            count={asks.rows.length}
          />
          <Group aria-label={JOIN_REQUEST_WORDS.section}>
            {asks.rows.map((row) => {
              const name = joinRequestName(row);
              return (
                <Row
                  key={row.id}
                  title={name}
                  meta={row.name ? row.school_email : undefined}
                  trailing={
                    <span className="fr:flex fr:items-center fr:gap-1">
                      <Button
                        label={JOIN_REQUEST_WORDS.invite}
                        size="small"
                        says={`${JOIN_REQUEST_WORDS.invite} ${name}`}
                        pending={asks.inviting(row)}
                        onClick={() => asks.invite(row)}
                      />
                      <MoreMenu
                        size="small"
                        label={JOIN_REQUEST_WORDS.actions(name)}
                        entries={[
                          {
                            label: JOIN_REQUEST_WORDS.dismiss,
                            icon: "close",
                            onSelect: () => asks.dismiss(row),
                          },
                        ]}
                      />
                    </span>
                  }
                />
              );
            })}
          </Group>
        </section>
      ) : null}
      {section(WORDS.waitingSection, invited.waiting)}
      {section(WORDS.recentSection, invited.recent)}
      <Dialog
        track="invited-list: ask title"
        open={list.asking}
        onOpenChange={(open) => {
          if (!open) list.cancel();
        }}
        title={list.askTitle}
        line={WORDS.takeBackLine}
        actions={
          <>
            <Button label={WORDS.cancel} size="small" onClick={list.cancel} />
            <Button
              label={WORDS.takeBack}
              size="small"
              variant="danger"
              pending={list.revoking}
              onClick={list.takeBack}
            />
          </>
        }
      />
    </>
  );
}

const ICONS = {
  link: "link",
  again: "email",
  revoke: "delete",
} as const;
