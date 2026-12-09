"use client";

import { useState } from "react";
import { Link2, Mail, Trash2 } from "lucide-react";
import {
  DIRECTORY_WORDS as WORDS,
  inviteMenuActions,
  invitedRowLine,
  invitedRowStatus,
  invitedRowTitle,
  invitedRowWord,
  useEmailInvites,
  useRevokeInvite,
  type Directory,
  type InvitedRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { mintJoinUrl } from "@repo/validation";
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";

/**
 * Who has not joined yet (R15Directory; Paul, 2026-11-30, 2:38 PM: "In
 * Directory, as an Invited list"), for people who can invite: Waiting, then
 * who joined or ran out in the last 14 days (`GET /v1/invites/invited`).
 * Waiting, joined and ran out are symbols, the word on hover. A row's menu
 * copies the link, sends an emailed invite again (the server retires the
 * older one once the new one is delivered) and takes it back, last and red,
 * after asking.
 */
export function InvitedList({ dir }: { dir: Directory }) {
  const { invited } = dir;
  const [takingBack, setTakingBack] = useState<InvitedRow | null>(null);
  const revoke = useRevokeInvite();
  const resend = useEmailInvites();

  if (invited.status === "error") {
    return (
      <ErrorCard
        title={WORDS.cantLoadInvited}
        error={invited.error}
        onRetry={invited.retry}
      />
    );
  }
  if (invited.status === "loading") {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }
  if (invited.waiting.length + invited.recent.length === 0) {
    return <EmptyLine>{WORDS.noInvites}</EmptyLine>;
  }

  const entriesOf = (row: InvitedRow): MenuEntry[] =>
    inviteMenuActions(row).map((action): MenuEntry => {
      switch (action) {
        case "link":
          return {
            label: WORDS.copyLink,
            icon: <Link2 />,
            onSelect: () => {
              let link: string;
              try {
                link = mintJoinUrl(window.location.origin, row.token);
              } catch {
                toast({ line: WORDS.copyLinkFailed });
                return;
              }
              copyText(link, WORDS.linkCopied, WORDS.copyLinkFailed);
            },
          };
        case "again":
          return {
            label: WORDS.sendAgain,
            icon: <Mail />,
            disabled: resend.isPending,
            onSelect: () =>
              resend.mutate(
                { role: row.role, emails: [row.email ?? ""] },
                {
                  // The invite is made even when its email didn't go, which
                  // the answer lists in `failed` rather than as an error.
                  onSuccess: (answer) =>
                    toast({
                      line:
                        answer.failed.length > 0
                          ? WORDS.sendAgainFailed
                          : WORDS.sentAgain(row.email ?? ""),
                    }),
                  onError: (error) =>
                    toast({
                      line: `${WORDS.sendAgainFailed}. ${errorCopy(error)}`,
                    }),
                },
              ),
          };
        default:
          return {
            label: WORDS.takeBack,
            icon: <Trash2 />,
            danger: true,
            onSelect: () => setTakingBack(row),
          };
      }
    });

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

  const what = takingBack
    ? takingBack.reusable
      ? null
      : (takingBack.email ?? WORDS.anInvite)
    : null;
  return (
    <>
      {section(WORDS.waitingSection, invited.waiting)}
      {section(WORDS.recentSection, invited.recent)}
      <Dialog
        open={takingBack !== null}
        onOpenChange={(open) => {
          if (!open) setTakingBack(null);
        }}
        title={what ? WORDS.takeBackTitle(what) : WORDS.takeBackLinkTitle}
        line={WORDS.takeBackLine}
        actions={
          <>
            <Button size="small" onClick={() => setTakingBack(null)}>
              {WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              pending={revoke.isPending}
              onClick={() => {
                if (!takingBack) return;
                revoke.mutate(takingBack.id, {
                  onSuccess: () => {
                    setTakingBack(null);
                    toast({ line: WORDS.takenBack });
                  },
                  onError: (error) =>
                    toast({
                      line: `${WORDS.takeBackFailed}. ${errorCopy(error)}`,
                    }),
                });
              }}
            >
              {WORDS.takeBack}
            </Button>
          </>
        }
      />
    </>
  );
}
