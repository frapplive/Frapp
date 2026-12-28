import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  chapterListingLine,
  councilChapterStanding,
  councilChapterWaiting,
  councilChaptersView,
  chapterInviteDay,
  councilMemberSteps,
  COUNCIL_CHAPTERS_LISTS,
  COUNCIL_MEMBER_STEP_WORDS,
  councilIdentity,
  groupCouncilChapters,
  invitedChapters,
  useCouncil,
  useCouncilChapterInvites,
  useCouncilChapters,
  useCouncilChapterSteps,
  useCouncilOfficerList,
  useInviteOptions,
  type CouncilChapterInvite,
  type CouncilChapterRow,
  type CouncilChaptersList,
  type CouncilMemberStep,
  type InviteOption,
} from "@repo/hooks";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_HOME_COPY,
  COUNCIL_OFFICERS_WORDS,
  CONTROL_WORDS,
  can,
  councilPending,
  hasCouncilChapters,
  moreLabel,
} from "@repo/validation";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { ChapterEmailSheet } from "./chapter-email-sheet";
import { CouncilNotice } from "./council-notice";
import { CouncilOfficers } from "./council-officers";
import { InviteSheet } from "../directory/invite-sheet";
import { useShellAccess } from "../shell/use-shell-access";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useCopyEmails } from "../ui/copy-emails";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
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
import { ViewWord } from "@repo/ui/phone/view-word";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("chapters-screen: line");

/**
 * A council's Chapters on the phone (#8307): web's
 * `frapp/council/chapters-page.tsx` on the same hooks, model and steps
 * (`useCouncilChapterSteps`), pushed from the council's page, where web's
 * sidebar opens it.
 *
 * What needs the council's answer comes first (chapters asking to join,
 * each with Accept and a quiet Decline), then the member chapters (Suspend
 * or Reinstate and Remove from council in the row's "..." and its long
 * press), then invites still out (a quiet Cancel invite). Anything that
 * takes something away is asked first. Slack Connect's invitations,
 * GitHub's membership requests and Discord's members lay out who is
 * waiting, who is in and who was invited the same way. A chapter that isn't
 * on Frapp yet is invited by an officer's email (#9071), in the same list
 * and the same section.
 *
 * Each chapter shows by its public listing only: its own text mark on a
 * neutral tile (#6071; its logo is Paul's call, #8493) and its name, with
 * its kind and school in Invite a chapter, where they are searched; the
 * council's school is said once, over the list (#8570). Every council member reads the list; only
 * `council:chapters_manage` invites, answers, suspends and removes, and
 * opens Officers beside it (#8921): who to write to in every chapter
 * (`council-officers.tsx`).
 */
export function ChaptersScreen() {
  const {
    chapter,
    permissions = [],
    access,
    council: isCouncil,
  } = useShellAccess();
  const canManage = can("council:chapters_manage", permissions);
  const canInviteDelegates = can("members:invite", permissions);
  const space = chapter as
    | {
        id?: string;
        name?: string | null;
        council_type?: unknown;
        university?: string | null;
      }
    | undefined;
  const { data: council } = useCouncil(space?.id, { enabled: isCouncil });
  const held = councilPending(council?.review);
  const view = councilChaptersView({
    council: isCouncil,
    read: hasCouncilChapters(access),
    canManage,
    approved: council !== undefined && !held,
  });
  // Held until the space is known to be a council that this member may
  // read: a chapter's space never sends a read the API refuses (the gate
  // moves it on).
  const chaptersQuery = useCouncilChapters({ enabled: view.read });
  const invitesQuery = useCouncilChapterInvites({ enabled: view.invited });
  const [list, setList] = useState<CouncilChaptersList>("chapters");
  useOpenedAgain(() => setList("chapters"));
  const onOfficers = view.officers && list === "officers";
  const officers = useCouncilOfficerList({ enabled: onOfficers });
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

  // A member's menu, by the shared steps (`councilMemberSteps`), as web's.
  // While its step runs the rows stay, held, so the "..." never vanishes.
  const memberEntries = (row: CouncilChapterRow): MenuEntry[] => {
    const busy = steps.busy(row);
    return councilMemberSteps(row, canManage).flatMap((step): MenuEntry[] => {
      const entry: MenuEntry = {
        label: COUNCIL_MEMBER_STEP_WORDS[step].label,
        icon: MEMBER_STEP_ICONS[step],
        danger: COUNCIL_MEMBER_STEP_WORDS[step].danger || undefined,
        disabled: busy || undefined,
        onSelect: () => steps.member(row, step),
      };
      return COUNCIL_MEMBER_STEP_WORDS[step].danger
        ? ["separator", entry]
        : [entry];
    });
  };

  let body;
  if (onOfficers) {
    body = <CouncilOfficers list={officers} />;
  } else if (isCouncil && !view.read) {
    body = <EmptyLine line={COPY.noAccess} />;
  } else if (chaptersQuery.isPending) {
    body = (
      <Skeleton label={COPY.candidatesLoading}>
        <SkeletonRow lead="thing" meta={false} />
        <SkeletonRow lead="thing" meta={false} />
        <SkeletonRow lead="thing" meta={false} />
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
            <Group>
              {sets.requests.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  waiting
                  trailing={
                    <>
                      <Button
                        size="small"
                        label={COPY.accept}
                        says={`${COPY.accept}: ${row.chapter.name}`}
                        track={COPY.accept}
                        pending={steps.busy(row)}
                        onPress={() => steps.accept(row)}
                      />
                      {/* One rare step: a quiet button that asks first,
                          never a "..." holding one item (#7900). */}
                      <IconButton
                        size="small"
                        symbol="close"
                        label={`${COPY.decline}: ${row.chapter.name}`}
                        track={COPY.decline}
                        busy={steps.busy(row)}
                        onPress={() => steps.ask(row, "decline")}
                      />
                    </>
                  }
                />
              ))}
            </Group>
          </View>
        ) : null}

        {sets.members.length > 0 ? (
          <View>
            <SectionHeader title={COPY.members} count={sets.members.length} />
            <Group>
              {sets.members.map((row) => {
                const entries = memberEntries(row);
                return (
                  <ChapterRow
                    key={row.link.id}
                    row={row}
                    menu={entries.length > 0 ? entries : undefined}
                    trailing={
                      entries.length > 0 ? (
                        <MoreMenu
                          size="small"
                          label={moreLabel(row.chapter.name)}
                          track="Chapter actions"
                          entries={entries}
                        />
                      ) : undefined
                    }
                  />
                );
              })}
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
                      waiting={!held}
                      emphasis="read"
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

  const { asking } = steps;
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
      {school ? (
        <Text style={[styles.meta, styles.inset]}>{school}</Text>
      ) : null}
      {body}
      <Dialog
        track="chapters-screen: title"
        open={asking !== null}
        onClose={steps.dismiss}
        title={asking ? asking.words.title(asking.name) : ""}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={steps.dismiss}
            />
            <Button
              variant="danger"
              label={asking?.words.confirm ?? ""}
              track="Confirm chapter step"
              onPress={steps.confirm}
            />
          </>
        }
      />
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
 * One chapter: its mark, its name, "Suspended" under it for a suspended
 * member, and what can be done; one waiting on an answer says who asked, and
 * when.
 */
function ChapterRow({
  row,
  waiting = false,
  trailing,
  menu,
  emphasis,
}: {
  row: CouncilChapterRow;
  /** Says who asked and the day, for a link still waiting. */
  waiting?: boolean;
  trailing?: React.ReactNode;
  menu?: readonly MenuEntry[];
  emphasis?: "read";
}) {
  const standing = councilChapterStanding(row);
  const asked = waiting ? councilChapterWaiting(row) : null;
  return (
    <Row
      lead={
        <ChapterMark
          name={row.chapter.name}
          size="wide"
          tone="neutral"
          text={row.chapter.mark_text}
        />
      }
      title={row.chapter.name}
      meta={standing ?? asked?.who ?? asked?.day ?? undefined}
      metaTone={standing ? "warn" : "muted"}
      metaSymbol={standing ? "block" : undefined}
      detail={asked?.who ? (asked.day ?? undefined) : undefined}
      wrap={Boolean(asked?.who)}
      emphasis={emphasis}
      menu={menu}
      track="Council chapter"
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
  const { name, mark_text } = invite.chapter;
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
      lead={
        <ChapterMark name={name} size="wide" tone="neutral" text={mark_text} />
      }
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
              lead: (
                <ChapterMark
                  name={item.chapter.name}
                  size="wide"
                  tone="neutral"
                  text={item.chapter.mark_text}
                />
              ),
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

/** Each member step's symbol on the phone. */
const MEMBER_STEP_ICONS: Record<CouncilMemberStep, SymbolName> = {
  reinstate: "retry",
  suspend: "block",
  remove: "close",
};

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  meta: {
    ...text("meta"),
    color: color.textMuted,
    paddingBottom: space[3],
  },
  sections: { gap: space[4] },
});
