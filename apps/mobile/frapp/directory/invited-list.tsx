import { useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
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
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { size } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { type MenuEntry, MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast, toastLine } from "../ui/toast";

/**
 * Who has not joined yet, on the phone (R15Directory's "Who has not joined
 * yet", the plus invites), web's `frapp/directory/invited-list.tsx`: for
 * people who can invite, Waiting, then who joined or ran out in the last 14
 * days (`GET /v1/invites/invited`). Waiting, joined and ran out are
 * symbols, the word on a press. A row's menu (a long press, or its "...")
 * copies the link, sends an emailed invite again (the server retires the
 * older one once the new one is delivered) and takes it back, last and
 * red, after asking.
 */
export function InvitedList({ dir }: { dir: Directory }) {
  const { invited } = dir;
  const [takingBack, setTakingBack] = useState<InvitedRow | null>(null);
  const revoke = useRevokeInvite();
  const resend = useEmailInvites();

  if (invited.status === "error") {
    return (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.cantLoadInvited}
          error={invited.error}
          onRetry={invited.retry}
        />
      </View>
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
    return <EmptyLine line={WORDS.noInvites} />;
  }

  const entriesOf = (row: InvitedRow): MenuEntry[] =>
    inviteMenuActions(row).map((action): MenuEntry => {
      switch (action) {
        case "link":
          return {
            label: WORDS.copyLink,
            icon: "copy",
            onSelect: () =>
              void Clipboard.setStringAsync(webJoinUrl(row.token)).then(
                () => toast({ line: WORDS.linkCopied }),
                () => toast({ line: WORDS.copyLinkFailed }),
              ),
          };
        case "again":
          return {
            label: WORDS.sendAgain,
            icon: "message",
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
                      line: toastLine(WORDS.sendAgainFailed, errorCopy(error)),
                    }),
                },
              ),
          };
        default:
          return {
            label: WORDS.takeBack,
            icon: "delete",
            danger: true,
            onSelect: () => setTakingBack(row),
          };
      }
    });

  const section = (title: string, rows: readonly InvitedRow[]) =>
    rows.length > 0 ? (
      <View>
        <SectionHeader title={title} count={rows.length} />
        <Group>
          {rows.map((row, index) => {
            const name = invitedRowTitle(row);
            const entries = entriesOf(row);
            return (
              <Row
                key={`${row.id}:${index}`}
                title={name}
                meta={invitedRowLine(row, dir.viewerId)}
                // A joined row has nothing left to do, so it has no menu.
                menu={entries.length > 0 ? entries : undefined}
                trailing={
                  <>
                    <StatusSymbol
                      status={invitedRowStatus(row)}
                      word={invitedRowWord(row)}
                    />
                    {entries.length > 0 ? (
                      <MoreMenu
                        size="base"
                        label={WORDS.inviteActions(name)}
                        entries={entries}
                      />
                    ) : null}
                  </>
                }
              />
            );
          })}
        </Group>
      </View>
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
        onClose={() => setTakingBack(null)}
        title={what ? WORDS.takeBackTitle(what) : WORDS.takeBackLinkTitle}
        line={WORDS.takeBackLine}
        actions={
          <>
            <Button
              size="base"
              variant="quiet"
              label={WORDS.cancel}
              onPress={() => setTakingBack(null)}
            />
            <Button
              size="base"
              variant="danger"
              label={WORDS.takeBack}
              pending={revoke.isPending}
              onPress={() => {
                if (!takingBack) return;
                revoke.mutate(takingBack.id, {
                  onSuccess: () => {
                    setTakingBack(null);
                    toast({ line: WORDS.takenBack });
                  },
                  onError: (error) =>
                    toast({
                      line: toastLine(WORDS.takeBackFailed, errorCopy(error)),
                    }),
                });
              }}
            />
          </>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
