"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  chapterListingLine,
  chapterSettingsPages,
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
  useCurrentChapter,
  useInviteOptions,
  useSettingsPages,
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
  nothingMatchesLine,
} from "@repo/validation";
import { InviteDialog } from "../directory/invite-dialog";
import { ChapterMark } from "../shell/chapter-mark";
import { EmptyPlace } from "../ui/empty-place";
import { S } from "../ui/symbol";
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS, shellPage } from "../shell/pages";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "../ui/button";
import { CopyEmailsButton } from "../ui/copy-emails-button";
import { Dialog } from "../ui/dialog";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OptionSearch,
} from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { tellAs } from "../ui/toast";
import { ChapterEmailDialog } from "./chapter-email-dialog";
import { CouncilOfficers } from "./council-officers";

const tell = tellAs("chapters-page: line");

/**
 * A council's Chapters in the new Frapp (3H step 3, #7695; board
 * P3HCouncil): the council's home, the page its sidebar opens first after
 * Messages. Today's `/chapters` (`components/affiliations/
 * council-chapters-page.tsx`, #5974) in the new look, at its address.
 *
 * What needs the council's answer comes first (the chapters asking to join,
 * each with Accept and a quiet Decline), then the member chapters
 * (Suspend or Reinstate, and Remove from council, asked first), then the
 * invites still out (a quiet Cancel invite). Decline and Cancel invite are
 * one rare step each, so a quiet button that asks first, never a "..."
 * holding one item (#7900). A chapter that isn't on Frapp yet is invited by
 * an officer's email (#9071), in the same list and the same section. Slack
 * Connect's invitations, GitHub's organization membership requests and
 * Discord's server members lay out who is waiting, who is in and who was
 * invited the same way.
 *
 * Each chapter shows by its public listing only, its mark and name, with
 * its kind and school in Invite a chapter, where they are searched. The
 * council's school is said once, in the header (#8570). The
 * mark is the chapter's own text mark (its short name or the letters it
 * shows, else its initials, #6071), on a neutral tile, never the council's
 * colour; its logo stays the chapter's (Paul's call, #8493). Every council
 * member reads the list (`members:view`); only `council:chapters_manage`
 * invites, answers and suspends or removes, so a delegate sees the member
 * chapters alone. The header's "..." holds Invite delegates (the
 * Directory's own invite dialog) and Council settings, each for whoever can
 * use it.
 *
 * Officers (#8921), beside Chapters in the header for the same officers, is
 * who to write to in every chapter: `council-officers.tsx`.
 */
export function ChaptersPage() {
  const router = useRouter();
  const page = shellPage(PAGE_PATHS.chapters);
  const onClose = page.closes ? () => router.push(CHAT_PATH) : undefined;
  const { access } = useShellAccess();
  const permissions = access.permissions ?? [];
  const isCouncil = access.kind === "council";
  const canManage = can("council:chapters_manage", permissions);
  const canInviteDelegates = can("members:invite", permissions);
  // The Settings window's own rule, as the chapter's menu reads it.
  const canOpenSettings =
    chapterSettingsPages(useSettingsPages("web").pages).length > 0;
  const chapter = useCurrentChapter().data as
    | {
        id?: string;
        name?: string;
        council_type?: unknown;
        university?: string;
      }
    | undefined;
  const { data: council } = useCouncil(chapter?.id, { enabled: isCouncil });
  const held = councilPending(council?.review);
  // Held until the space is known to be a council, so a chapter's typed
  // visit never sends a read the API refuses before the gate moves it on.
  const view = councilChaptersView({
    council: isCouncil,
    read: hasCouncilChapters(access),
    canManage,
    approved: council !== undefined && !held,
  });
  const chaptersQuery = useCouncilChapters({ enabled: view.read });
  const invitesQuery = useCouncilChapterInvites({ enabled: view.invited });
  const [list, setList] = useState<CouncilChaptersList>("chapters");
  const onOfficers = view.officers && list === "officers";
  const officers = useCouncilOfficerList({ enabled: onOfficers });
  // What each press does is the phone's too (`useCouncilChapterSteps`).
  const steps = useCouncilChapterSteps({ held, tell });
  const { asking } = steps;
  const [picking, setPicking] = useState(false);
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

  const name = council?.name ?? chapter?.name ?? "";
  const { school } = councilIdentity(council, chapter);

  const more: MenuEntry[] = [];
  if (canInviteDelegates) {
    more.push({
      label: COUNCIL_HOME_COPY.invite,
      icon: <S.invite aria-hidden="true" />,
      onSelect: () => setInvitingDelegates(true),
    });
  }
  if (canOpenSettings) {
    more.push({
      label: COUNCIL_HOME_COPY.settings,
      icon: <S.settings aria-hidden="true" />,
      onSelect: () => router.push(PLACE_PATHS.chapterSettings),
    });
  }

  // A member's menu, by the shared steps (`councilMemberSteps`), as the
  // phone's. While its step runs the entries stay, held, so the "..." keeps
  // its place and the focus.
  const memberEntries = (row: CouncilChapterRow): MenuEntry[] =>
    councilMemberSteps(row, canManage).flatMap((step): MenuEntry[] => {
      const entry: MenuEntry = {
        label: COUNCIL_MEMBER_STEP_WORDS[step].label,
        icon: MEMBER_STEP_ICONS[step],
        danger: COUNCIL_MEMBER_STEP_WORDS[step].danger || undefined,
        disabled: steps.busy(row) || undefined,
        onSelect: () => steps.member(row, step),
      };
      return COUNCIL_MEMBER_STEP_WORDS[step].danger
        ? ["separator", entry]
        : [entry];
    });

  let body;
  if (onOfficers) {
    body = <CouncilOfficers list={officers} />;
  } else if (isCouncil && !view.read) {
    body = <EmptyLine>{COPY.noAccess}</EmptyLine>;
  } else if (chaptersQuery.isPending) {
    body = (
      <Skeleton label={COPY.candidatesLoading}>
        <div className="fr:flex fr:flex-col fr:gap-1">
          <SkeletonRow lead="thing" size="compact" />
          <SkeletonRow lead="thing" size="compact" />
          <SkeletonRow lead="thing" size="compact" />
        </div>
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
      <>
        {view.requests && sets.requests.length > 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader title={COPY.requests} count={sets.requests.length} />
            <Group>
              {sets.requests.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  busy={steps.busy(row)}
                  waiting
                  action={
                    <>
                      <Button
                        size="small"
                        pending={steps.busy(row)}
                        aria-label={`${COPY.accept}: ${row.chapter.name}`}
                        onClick={() => steps.accept(row)}
                      >
                        {COPY.accept}
                      </Button>
                      {/* One rare step: a quiet button that asks first,
                          never a "..." holding one item (#7900). */}
                      <IconButton
                        size="small"
                        label={`${COPY.decline}: ${row.chapter.name}`}
                        word={COPY.decline}
                        disabled={steps.busy(row)}
                        onClick={() => steps.ask(row, "decline")}
                      >
                        <S.close aria-hidden="true" />
                      </IconButton>
                    </>
                  }
                  entries={[]}
                />
              ))}
            </Group>
          </section>
        ) : null}

        {sets.members.length > 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader title={COPY.members} count={sets.members.length} />
            <Group>
              {sets.members.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  busy={steps.busy(row)}
                  entries={memberEntries(row)}
                />
              ))}
            </Group>
          </section>
        ) : sets.requests.length === 0 ? (
          <EmptyPlace
            place="chapters"
            onAdd={view.invite ? () => setPicking(true) : undefined}
            opens={(button) => (
              <InviteChapterPicker
                open={picking}
                onOpenChange={setPicking}
                align="center"
                trigger={button}
                onPick={steps.invite}
              />
            )}
          />
        ) : null}

        {view.invited && (invited.length > 0 || invitesFailed) ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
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
                      busy={steps.busy(item.row)}
                      // Held invites haven't been sent, so they have no day.
                      waiting={!held}
                      emphasis="read"
                      action={
                        <IconButton
                          size="small"
                          label={`${COPY.cancelInvite}: ${item.row.chapter.name}`}
                          word={COPY.cancelInvite}
                          disabled={steps.busy(item.row)}
                          onClick={() => steps.ask(item.row, "cancel")}
                        >
                          <S.close aria-hidden="true" />
                        </IconButton>
                      }
                      entries={[]}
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
          </section>
        ) : null}
      </>
    );
  }

  return (
    <>
      <Pane>
        <PaneHeader
          title={page.title}
          meta={school ?? undefined}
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
              <InviteChapterPicker
                open={picking}
                onOpenChange={setPicking}
                trigger={
                  <Button variant="main" pending={steps.inviting}>
                    {COPY.invite}
                  </Button>
                }
                onPick={steps.invite}
              />
            ) : undefined
          }
          more={more}
          onClose={onClose}
        />
        <PaneBody>{body}</PaneBody>
      </Pane>
      <Dialog
        track="chapters-page: title"
        open={asking !== null}
        onOpenChange={(open) => !open && steps.dismiss()}
        title={asking ? asking.words.title(asking.name) : ""}
        actions={
          <>
            <Button onClick={steps.dismiss}>{CONTROL_WORDS.cancel}</Button>
            <Button
              variant="danger"
              track="Confirm chapter step"
              onClick={steps.confirm}
            >
              {asking?.words.confirm ?? ""}
            </Button>
          </>
        }
      />
      <ChapterEmailDialog form={steps.email} />
      {canInviteDelegates ? (
        <InviteDialog
          open={invitingDelegates}
          onOpenChange={setInvitingDelegates}
          chapterName={name || null}
        />
      ) : null}
    </>
  );
}

/** Each member step's symbol on web. */
const MEMBER_STEP_ICONS: Record<CouncilMemberStep, React.ReactNode> = {
  reinstate: <S.retry aria-hidden="true" />,
  suspend: <S.block aria-hidden="true" />,
  remove: <S.close aria-hidden="true" />,
};

/**
 * One chapter: its mark, its name, "Suspended" beside it for a suspended
 * member, and what can be done. One line each, so a council of 50 reads as
 * a list of names; one waiting on an answer says who asked, and when.
 */
function ChapterRow({
  row,
  busy,
  waiting = false,
  action,
  entries,
  emphasis,
}: {
  row: CouncilChapterRow;
  busy: boolean;
  /** Says who asked and the day, for a link still waiting. */
  waiting?: boolean;
  action?: React.ReactNode;
  /** The row's "..." entries; none draws no "...". */
  entries: readonly MenuEntry[];
  emphasis?: "read";
}) {
  const standing = councilChapterStanding(row);
  const asked = waiting ? councilChapterWaiting(row) : null;
  return (
    <Row
      size="compact"
      lead={
        <ChapterMark
          name={row.chapter.name}
          size="wide"
          tone="neutral"
          text={row.chapter.mark_text}
        />
      }
      title={
        standing ? (
          // The word drops under the name where both don't fit, so the name
          // is never what gives way.
          <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3">
            <span className="fr:max-w-full fr:truncate">
              {row.chapter.name}
            </span>
            <span className="fr:flex fr:min-w-0 fr:max-w-full fr:items-center fr:gap-1.5 fr:text-meta fr:font-semibold fr:text-warn">
              <S.block
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0"
              />
              <span className="fr:truncate">{standing}</span>
            </span>
          </span>
        ) : (
          row.chapter.name
        )
      }
      meta={asked?.who ?? undefined}
      emphasis={emphasis}
      trailingFolds={action !== undefined}
      // The "..."'s entries on a right click too, as the phone's long press.
      menu={entries}
      menuLabel={moreLabel(row.chapter.name)}
      trailing={
        action || entries.length > 0 ? (
          <span
            className="fr:flex fr:items-center fr:gap-1"
            aria-busy={busy ? true : undefined}
          >
            {asked?.day ? (
              <span className="fr:mr-1 fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
                {asked.day}
              </span>
            ) : null}
            {action}
            {entries.length > 0 ? (
              <MoreMenu label={moreLabel(row.chapter.name)} entries={entries} />
            ) : null}
          </span>
        ) : undefined
      }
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
  const entries: MenuEntry[] = onFrapp
    ? []
    : [
        {
          label: COPY.changeEmail,
          icon: <S.email aria-hidden="true" />,
          disabled: busy || undefined,
          onSelect: () => steps.changeEmail(invite),
        },
        "separator",
        {
          label: COPY.cancelInvite,
          icon: <S.close aria-hidden="true" />,
          danger: true,
          disabled: busy || undefined,
          onSelect: cancel,
        },
      ];
  // Held invites haven't been sent, so they have no day.
  const day = held ? null : chapterInviteDay(invite);
  return (
    <Row
      size="compact"
      lead={
        <ChapterMark name={name} size="wide" tone="neutral" text={mark_text} />
      }
      title={name}
      meta={invite.email ?? undefined}
      emphasis="read"
      trailingFolds
      menu={entries}
      menuLabel={moreLabel(name)}
      trailing={
        <span
          className="fr:flex fr:items-center fr:gap-1"
          aria-busy={busy ? true : undefined}
        >
          {day ? (
            <span className="fr:mr-1 fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
              {day}
            </span>
          ) : null}
          {onFrapp ? (
            <>
              <Button
                size="small"
                pending={busy}
                aria-label={`${COPY.sendInvite}: ${name}`}
                onClick={() => steps.inviteNow(invite)}
              >
                {COPY.sendInvite}
              </Button>
              <IconButton
                size="small"
                label={`${COPY.cancelInvite}: ${name}`}
                word={COPY.cancelInvite}
                disabled={busy}
                onClick={cancel}
              >
                <S.close aria-hidden="true" />
              </IconButton>
            </>
          ) : (
            <MoreMenu label={moreLabel(name)} entries={entries} />
          )}
        </span>
      }
    />
  );
}

/**
 * Invite a chapter: the header's main action, or the empty page's own
 * button, opening a list of the chapters at the council's school it can invite, suggested ones (the council type's
 * archetypes) first and the ones not on Frapp yet last, with a search line.
 * Drawn only for someone who can invite, so only they read the list.
 */
function InviteChapterPicker({
  open,
  onOpenChange,
  trigger,
  align = "end",
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactNode;
  align?: "center" | "end";
  onPick: (option: InviteOption) => void;
}) {
  const [query, setQuery] = useState("");
  const { status, groups, missing } = useInviteOptions(open, query);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
      align={align}
      width="content"
      padded={false}
      label={COPY.invite}
      className="fr:min-w-menu"
      trigger={trigger}
    >
      {status ? (
        <p role="status" className={OPTION_EMPTY_CLASS}>
          {status}
        </p>
      ) : (
        <Command
          label={COPY.invite}
          shouldFilter={false}
          className="fr:outline-none"
        >
          <OptionSearch
            value={query}
            onValueChange={setQuery}
            placeholder={COPY.findChapter}
          />
          <Command.List className={OPTION_LIST_CLASS}>
            <Command.Empty className={OPTION_EMPTY_CLASS}>
              {nothingMatchesLine(query)}
            </Command.Empty>
            {missing ? (
              <p role="status" className={OPTION_EMPTY_CLASS}>
                {missing}
              </p>
            ) : null}
            {groups.map((group) => (
              <Command.Group
                key={group.heading}
                heading={group.heading}
                className="fr:[&_[cmdk-group-heading]]:px-2.5 fr:[&_[cmdk-group-heading]]:pt-2 fr:[&_[cmdk-group-heading]]:pb-1 fr:[&_[cmdk-group-heading]]:text-meta fr:[&_[cmdk-group-heading]]:text-text-muted"
              >
                {group.items.map((item) => (
                  <Command.Item
                    key={item.value}
                    value={item.value}
                    onSelect={() => {
                      onOpenChange(false);
                      setQuery("");
                      onPick(item);
                    }}
                    className={OPTION_ROW_CLASS}
                  >
                    <ChapterMark
                      name={item.chapter.name}
                      size="wide"
                      tone="neutral"
                      text={item.chapter.mark_text}
                    />
                    <span className="fr:min-w-0 fr:flex-1">
                      <span className="fr:block fr:truncate">
                        {item.chapter.name}
                      </span>
                      <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
                        {chapterListingLine(item.chapter)}
                      </span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      )}
    </Popover>
  );
}
