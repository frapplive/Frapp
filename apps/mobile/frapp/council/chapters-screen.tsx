import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  chapterListingLine,
  councilChapterStanding,
  chapterInviteDay,
  COUNCIL_CHAPTER_WORDS,
  COUNCIL_CHAPTERS_LISTS,
  councilIdentity,
  groupCouncilChapters,
  invitedChapters,
  useCouncilChapterInvites,
  useCouncilChapterList,
  useCouncilChaptersAccess,
  useCouncilChapterSteps,
  useInviteOptions,
  type CouncilChapterInvite,
  type CouncilChapterRow,
  type CouncilChaptersList,
  type InviteOption,
} from "@repo/hooks";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_HOME_COPY,
  COUNCIL_OFFICERS_WORDS,
  can,
  moreLabel,
} from "@repo/validation";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { ChapterEmailSheet } from "./chapter-email-sheet";
import { CouncilNotice } from "./council-notice";
import { CouncilOfficers } from "./council-officers";
import { ChapterStepDialog } from "./chapter-steps";
import { InviteSheet } from "../directory/invite-sheet";
import { councilChapterPath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useCopyEmails } from "../ui/copy-emails";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { PickerList } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { useOpenedAgain } from "../ui/opened-again";
import { Screen } from "../ui/screen";
import { Header } from "../ui/header";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";
import { ViewWord } from "@repo/ui/phone/view-word";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("chapters-screen: line");

/**
 * A council's Chapters on the phone (#8307, #9148): web's
 * `frapp/council/chapters-page.tsx` on the same hooks and steps, pushed from
 * the council's page. A row or a card opens that chapter
 * (`chapter-screen.tsx`); a member's row holds its steps under a long press.
 *
 * Every council member reads the list. Only `council:chapters_manage`
 * invites, answers, suspends and removes, and opens Officers beside it
 * (#8921): who to write to in every chapter (`council-officers.tsx`).
 */
export function ChaptersScreen({
  opensOn = "chapters",
}: {
  /** The list a link names. */
  opensOn?: CouncilChaptersList;
} = {}) {
  const { chapter, permissions = [], access } = useShellAccess();
  const canInviteDelegates = can("members:invite", permissions);
  const space = chapter as
    | {
        id?: string;
        name?: string | null;
        council_type?: unknown;
        university?: string | null;
      }
    | undefined;
  const who = useCouncilChaptersAccess(access, space?.id);
  const { council, held, isCouncil, view } = who;
  const listed = useCouncilChapterList(who);
  const { query: chaptersQuery, officers } = listed;
  const invitesQuery = useCouncilChapterInvites({ enabled: view.invited });
  const nav = useShellNav();
  const open = (row: CouncilChapterRow) =>
    nav(councilChapterPath(row.chapter.id));
  const [list, setList] = useState<CouncilChaptersList>(opensOn);
  useOpenedAgain(() => setList("chapters"));
  const onOfficers = view.officers && list === "officers";
  const copyEmails = useCopyEmails(officers.emails);
  const steps = useCouncilChapterSteps({ held, tell });
  const [inviting, setInviting] = useState(false);
  const [invitingDelegates, setInvitingDelegates] = useState(false);

  const sets = useMemo(
    () => groupCouncilChapters(chaptersQuery.data ?? []),
    [chaptersQuery.data],
  );
  const invited = useMemo(
    () => invitedChapters(sets.invited, invitesQuery.data ?? []),
    [sets.invited, invitesQuery.data],
  );
  const invitesFailed = invitesQuery.isError && !invitesQuery.data;
  const name = council?.name ?? space?.name ?? "";
  const { school } = councilIdentity(council, space ?? undefined);

  // Council settings stay on web: a council's settings aren't on the phone
  // (Paul, 2026-12-11, `settings-pages.ts`), so the "..." holds Invite
  // delegates alone, drawn over this screen as web's dialog is.
  const more: MenuEntry[] = canInviteDelegates
    ? [
        {
          label: COUNCIL_HOME_COPY.invite,
          icon: "invite",
          onSelect: () => setInvitingDelegates(true),
        },
      ]
    : [];

  let body;
  if (onOfficers) {
    body = <CouncilOfficers list={officers} />;
  } else if (isCouncil && !view.read) {
    body = <EmptyLine line={COPY.noAccess} />;
  } else if (listed.coming) {
    // Each lands with a line under its name where its president is shown.
    const landsWithLine = who.coming || view.officers;
    body = (
      <Skeleton label={COPY.candidatesLoading}>
        <SkeletonRow lead="thing" meta={landsWithLine} />
        <SkeletonRow lead="thing" meta={landsWithLine} />
        <SkeletonRow lead="thing" meta={landsWithLine} />
      </Skeleton>
    );
  } else if (chaptersQuery.isError && !chaptersQuery.data) {
    body = (
      <ErrorCard
        title={COPY.loadFailedTitle}
        error={chaptersQuery.error}
        onRetry={() => void chaptersQuery.refetch()}
        retrying={chaptersQuery.isFetching}
      />
    );
  } else {
    body = (
      <View style={styles.sections}>
        {view.requests && sets.requests.length > 0 ? (
          <View>
            <SectionHeader title={COPY.requests} count={sets.requests.length} />
            <TaskStack>
              {sets.requests.map((row) => {
                const { name } = row.chapter;
                return (
                  <PressedTask
                    key={row.link.id}
                    track="Chapter asking to join"
                    title={name}
                    line={COUNCIL_CHAPTER_WORDS.askedToJoin(
                      row.link.asked_by?.name ?? null,
                    )}
                    lead={<ChapterMark {...markOf(row.chapter)} size="wide" />}
                    onOpen={() => open(row)}
                    take={{
                      word: COPY.accept,
                      label: `${COPY.accept}: ${name}`,
                      track: COPY.accept,
                      unmet: null,
                      pending: steps.busy(row),
                      onPress: () => steps.accept(row),
                    }}
                  />
                );
              })}
            </TaskStack>
          </View>
        ) : null}

        {sets.members.length > 0 ? (
          <View>
            <SectionHeader title={COPY.members} count={sets.members.length} />
            <Group>
              {sets.members.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  president={listed.president(row)}
                  menu={steps.menu(row, who.canManage)}
                  onOpen={who.opens ? () => open(row) : undefined}
                />
              ))}
            </Group>
          </View>
        ) : sets.requests.length === 0 ? (
          <EmptyPlace
            place="chapters"
            onAdd={view.invite ? () => setInviting(true) : undefined}
          />
        ) : null}

        {view.invited && (invited.length > 0 || invitesFailed) ? (
          <View>
            <SectionHeader
              title={held ? COPY.invitedHeld : COPY.invited}
              count={invited.length > 0 ? invited.length : undefined}
            />
            {invited.length > 0 ? (
              <Group>
                {invited.map((item) =>
                  item.kind === "email" ? (
                    <EmailInviteRow
                      key={item.id}
                      invite={item.invite}
                      held={held}
                      steps={steps.emailInvite}
                    />
                  ) : (
                    <ChapterRow
                      key={item.id}
                      row={item.row}
                      // Held invites haven't been sent, so they have no day.
                      day={held ? null : chapterInviteDay(item.row.link)}
                      emphasis="read"
                      onOpen={() => open(item.row)}
                      trailing={
                        <IconButton
                          size="small"
                          symbol="close"
                          label={`${COPY.cancelInvite}: ${item.row.chapter.name}`}
                          track={COPY.cancelInvite}
                          busy={steps.busy(item.row)}
                          onPress={() => steps.ask(item.row, "cancel")}
                        />
                      }
                    />
                  ),
                )}
              </Group>
            ) : null}
            {invitesFailed ? (
              <ErrorCard
                title={COPY.invitesFailedTitle}
                error={invitesQuery.error}
                onRetry={() => void invitesQuery.refetch()}
                retrying={invitesQuery.isFetching}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <Screen
      bar={{
        backTo: name || undefined,
        main: onOfficers
          ? copyEmails
          : view.invite
            ? {
                label: COPY.invite,
                symbol: "plus",
                pending: steps.inviting,
                onPress: () => setInviting(true),
              }
            : null,
      }}
      refreshable
      header={
        <Header
          title={COPY.title}
          line={school ?? undefined}
          picture="columns"
          view={
            view.officers ? (
              <ViewWord
                label={COUNCIL_OFFICERS_WORDS.views}
                views={COUNCIL_CHAPTERS_LISTS}
                value={list}
                onChange={setList}
              />
            ) : undefined
          }
          more={more}
        />
      }
    >
      <CouncilNotice />
      {body}
      <ChapterStepDialog steps={steps} />
      {canInviteDelegates ? (
        <InviteSheet
          open={invitingDelegates}
          onClose={() => setInvitingDelegates(false)}
          chapterName={name || null}
        />
      ) : null}
      {view.invite ? (
        <InviteChapterSheet
          open={inviting}
          onClose={() => setInviting(false)}
          onPick={(option) => {
            setInviting(false);
            steps.invite(option);
          }}
        />
      ) : null}
      <ChapterEmailSheet form={steps.email} />
    </Screen>
  );
}

/**
 * One chapter: its mark, its name over its president's, "Suspended" in its
 * place for a suspended member, or the day an invite went out.
 */
function ChapterRow({
  row,
  president,
  day,
  trailing,
  menu,
  emphasis,
  onOpen,
}: {
  row: CouncilChapterRow;
  president?: string;
  /** The day it was invited, while that waits. */
  day?: string | null;
  trailing?: React.ReactNode;
  menu?: readonly MenuEntry[];
  emphasis?: "read";
  /** Left out where the viewer may read nothing more of it. */
  onOpen?: () => void;
}) {
  const standing = councilChapterStanding(row);
  return (
    <Row
      lead={<ChapterMark {...markOf(row.chapter)} size="wide" />}
      title={row.chapter.name}
      meta={standing ?? president ?? day ?? undefined}
      metaTone={standing ? "warn" : "muted"}
      metaSymbol={standing ? "block" : undefined}
      emphasis={emphasis}
      menu={menu}
      track="Council chapter"
      onOpen={onOpen}
      trailing={trailing}
    />
  );
}

/**
 * An invite sent to an officer's email (#9071): the chapter, the address and
 * the day. Once somebody else has set the chapter up, it is invited as any
 * other is.
 */
function EmailInviteRow({
  invite,
  held,
  steps,
}: {
  invite: CouncilChapterInvite;
  held: boolean;
  steps: ReturnType<typeof useCouncilChapterSteps>["emailInvite"];
}) {
  const { name } = invite.chapter;
  const busy = steps.busy(invite);
  const cancel = () => steps.cancel(invite);
  const onFrapp = invite.chapter_id !== null;
  const entries: MenuEntry[] = [
    {
      label: COPY.changeEmail,
      icon: "email",
      disabled: busy || undefined,
      onSelect: () => steps.changeEmail(invite),
    },
    "separator",
    {
      label: COPY.cancelInvite,
      icon: "close",
      danger: true,
      disabled: busy || undefined,
      onSelect: cancel,
    },
  ];
  // Held invites haven't been sent, so they have no day.
  const day = held ? undefined : (chapterInviteDay(invite) ?? undefined);
  return (
    <Row
      lead={<ChapterMark {...markOf(invite.chapter)} size="wide" />}
      title={name}
      meta={invite.email ?? day}
      detail={invite.email ? day : undefined}
      wrap={invite.email !== null}
      emphasis="read"
      menu={onFrapp ? undefined : entries}
      track="Council chapter"
      trailing={
        onFrapp ? (
          <>
            <Button
              size="small"
              label={COPY.sendInvite}
              says={`${COPY.sendInvite}: ${name}`}
              track={COPY.sendInvite}
              pending={busy}
              onPress={() => steps.inviteNow(invite)}
            />
            <IconButton
              size="small"
              symbol="close"
              label={`${COPY.cancelInvite}: ${name}`}
              track={COPY.cancelInvite}
              busy={busy}
              onPress={cancel}
            />
          </>
        ) : (
          <MoreMenu
            size="small"
            label={moreLabel(name)}
            track="Chapter actions"
            entries={entries}
          />
        )
      }
    />
  );
}

/**
 * Invite a chapter: the chapters at the council's school it can invite,
 * suggested ones (the council type's archetypes) first and the ones not on
 * Frapp yet last, with a search line, in a sheet as the phone's long pickers
 * open. Read only while open.
 */
function InviteChapterSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (option: InviteOption) => void;
}) {
  const { status, groups, missing } = useInviteOptions(open, "");
  const options = groups.flatMap((group) => group.items);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={COPY.invite}
      height="tall"
      scrolls={false}
      edge="flush"
    >
      {status ? (
        <EmptyLine line={status} />
      ) : (
        <PickerList
          value={null}
          search={COPY.findChapter}
          note={missing}
          fills
          options={groups.flatMap((group) =>
            group.items.map((item) => ({
              value: item.value,
              label: item.chapter.name,
              detail: chapterListingLine(item.chapter) || undefined,
              group: group.heading,
              lead: <ChapterMark {...markOf(item.chapter)} size="wide" />,
            })),
          )}
          onPick={(id) => {
            const picked = options.find((option) => option.value === id);
            if (picked) onPick(picked);
          }}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[4] },
});
