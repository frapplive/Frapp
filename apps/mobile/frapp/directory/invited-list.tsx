import { StyleSheet, View } from "react-native";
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
import { JOIN_REQUEST_WORDS } from "@repo/validation";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { size } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { type MenuEntry, MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import {
  ErrorCard,
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { tellAs, toastLine } from "../ui/toast";
import { copyText } from "../ui/copy";

/**
 * Who has not joined yet, on the phone (R15Directory's "Who has not joined
 * yet", the plus invites), web's `frapp/directory/invited-list.tsx`: for
 * people who can invite, Waiting, then who joined or ran out in the last 14
 * days (`GET /v1/invites/invited`). A council's has who asked to join it over
 * them (#8757). Waiting, joined and ran out are
 * symbols, the word on a press. What a row's menu (a long press, or its
 * "...") does is web's too (`@repo/hooks/invited-list`).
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
  const asks = useJoinRequests(tellAs("invited-list: asked to join"));
  const list = useInvitedList({
    toast: tellAs("invited-list: line"),
    failedLine: (title, error) => toastLine(title, errorCopy(error)),
    copyLink: (row) =>
      copyText(
        webJoinUrl(row.token),
        WORDS.linkCopied,
        "Copy invite link",
        WORDS.copyLinkFailed,
      ),
  });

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
  if (invited.status === "loading" || asks.loading) {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonHeading over="section" />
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
    return <EmptyPlace place="invites" onAdd={onInvite} />;
  }

  const entriesOf = (row: InvitedRow): MenuEntry[] =>
    list.actionsOf(row).map(({ action, ...entry }) => ({
      ...entry,
      icon: ICONS[action],
    }));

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
                        size="small"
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

  return (
    <>
      {asks.failed ? (
        <View style={styles.inset}>
          <ErrorCard
            title={JOIN_REQUEST_WORDS.loadFailed}
            error={asks.error}
            onRetry={asks.retry}
            retrying={asks.retrying}
          />
        </View>
      ) : null}
      {asks.rows.length > 0 ? (
        <View>
          <SectionHeader
            title={JOIN_REQUEST_WORDS.section}
            count={asks.rows.length}
          />
          <Group>
            {asks.rows.map((row) => {
              const name = joinRequestName(row);
              const entries: MenuEntry[] = [
                {
                  label: JOIN_REQUEST_WORDS.dismiss,
                  icon: "close",
                  onSelect: () => asks.dismiss(row),
                },
              ];
              return (
                <Row
                  key={row.id}
                  title={name}
                  meta={row.name ? (row.school_email ?? undefined) : undefined}
                  menu={entries}
                  trailing={
                    <>
                      <Button
                        size="small"
                        label={JOIN_REQUEST_WORDS.invite}
                        accessibilityLabel={`${JOIN_REQUEST_WORDS.invite} ${name}`}
                        pending={asks.inviting(row)}
                        onPress={() => asks.invite(row)}
                      />
                      <MoreMenu
                        size="small"
                        label={JOIN_REQUEST_WORDS.actions(name)}
                        entries={entries}
                      />
                    </>
                  }
                />
              );
            })}
          </Group>
        </View>
      ) : null}
      {section(WORDS.waitingSection, invited.waiting)}
      {section(WORDS.recentSection, invited.recent)}
      <Dialog
        track="invited-list: ask title"
        open={list.asking}
        onClose={list.cancel}
        title={list.askTitle}
        line={WORDS.takeBackLine}
        actions={
          <>
            <Button
              variant="quiet"
              label={WORDS.cancel}
              onPress={list.cancel}
            />
            <Button
              variant="danger"
              label={WORDS.takeBack}
              pending={list.revoking}
              onPress={list.takeBack}
            />
          </>
        }
      />
    </>
  );
}

const ICONS = {
  link: "copy",
  again: "message",
  revoke: "delete",
} as const;

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
