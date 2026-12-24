import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  chapterListingLine,
  councilChapterStanding,
  councilChapterWaiting,
  councilChaptersView,
  councilMemberSteps,
  COUNCIL_CHAPTERS_LISTS,
  COUNCIL_MEMBER_STEP_WORDS,
  councilIdentity,
  groupCouncilChapters,
  inviteCandidateGroups,
  inviteCandidatesStatus,
  useCouncil,
  useCouncilChapters,
  useCouncilChapterSteps,
  useCouncilInviteCandidates,
  useCouncilOfficerList,
  type CouncilChapterRow,
  type CouncilChaptersList,
  type CouncilMemberStep,
  type InviteCandidate,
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
import { ChapterMark } from "../shell/chapter-mark";
import { CouncilNotice } from "./council-notice";
import { CouncilOfficers } from "./council-officers";
import { InviteSheet } from "../directory/invite-sheet";
import { useShellAccess } from "../shell/use-shell-access";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { CopyEmailsButton } from "../ui/copy-emails-button";
import { Dialog } from "../ui/dialog";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { PickerList } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Header } from "../ui/header";
import { SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { tellAs } from "../ui/toast";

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
 * waiting, who is in and who was invited the same way.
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
  const [list, setList] = useState<CouncilChaptersList>("chapters");
  const onOfficers = view.officers && list === "officers";
  const officers = useCouncilOfficerList({ enabled: onOfficers });
  const steps = useCouncilChapterSteps({ held, tell });
  const [inviting, setInviting] = useState(false);
  const [invitingDelegates, setInvitingDelegates] = useState(false);

  const sets = useMemo(
    () => groupCouncilChapters(chaptersQuery.data ?? []),
    [chaptersQuery.data],
  );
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
                        accessibilityLabel={`${COPY.accept}: ${row.chapter.name}`}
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

        <View>
          <SectionHeader
            title={COPY.members}
            count={sets.members.length > 0 ? sets.members.length : undefined}
          />
          {sets.members.length === 0 ? (
            <EmptyLine line={COPY.empty} />
          ) : (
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
          )}
        </View>

        {view.invited && sets.invited.length > 0 ? (
          <View>
            <SectionHeader
              title={held ? COPY.invitedHeld : COPY.invited}
              count={sets.invited.length}
            />
            <Group>
              {sets.invited.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  // Held invites haven't been sent, so they have no day.
                  waiting={!held}
                  emphasis="read"
                  trailing={
                    <IconButton
                      size="small"
                      symbol="close"
                      label={`${COPY.cancelInvite}: ${row.chapter.name}`}
                      track={COPY.cancelInvite}
                      busy={steps.busy(row)}
                      onPress={() => steps.ask(row, "cancel")}
                    />
                  }
                />
              ))}
            </Group>
          </View>
        ) : null}
      </View>
    );
  }

  const { asking } = steps;
  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={name || undefined}
          title={COPY.title}
          views={
            view.officers ? (
              <ViewSwitch
                label={COUNCIL_OFFICERS_WORDS.views}
                views={COUNCIL_CHAPTERS_LISTS}
                value={list}
                onChange={setList}
              />
            ) : undefined
          }
          action={
            onOfficers ? (
              <CopyEmailsButton emails={officers.emails} />
            ) : view.invite ? (
              <IconButton
                surface="glass"
                symbol="plus"
                label={COPY.invite}
                busy={steps.inviting}
                onPress={() => setInviting(true)}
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
        title={asking ? asking.words.title(asking.row.chapter.name) : ""}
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
          onPick={(candidate) => {
            setInviting(false);
            steps.invite(candidate);
          }}
        />
      ) : null}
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
 * Invite a chapter: the chapters at the council's school it can invite,
 * suggested ones (the council type's archetypes) first, with a search
 * line, in a sheet as the phone's long pickers open. Read only while open.
 */
function InviteChapterSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (candidate: InviteCandidate) => void;
}) {
  const candidates = useCouncilInviteCandidates({ enabled: open });
  const status = inviteCandidatesStatus(candidates);
  const groups = inviteCandidateGroups(candidates.data ?? [], "");
  const byId = new Map(
    (candidates.data ?? []).map((item) => [item.chapter.id, item]),
  );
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
          options={groups.flatMap((group) =>
            group.items.map((item) => ({
              value: item.chapter.id,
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
            const picked = byId.get(id);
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
