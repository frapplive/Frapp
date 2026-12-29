"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  chapterListingLine,
  chapterSettingsPages,
  councilChapterStanding,
  chapterAskedDay,
  chapterInviteDay,
  COUNCIL_CHAPTERS_LISTS,
  councilIdentity,
  groupCouncilChapters,
  invitedChapters,
  useCouncilChapterInvites,
  useCouncilChapterList,
  useCouncilChaptersAccess,
  useCouncilChapterSteps,
  useCurrentChapter,
  useInviteOptions,
  useSettingsPages,
  type CouncilChapterInvite,
  type CouncilChapterRow,
  type CouncilChaptersList,
  type InviteOption,
} from "@repo/hooks";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_HOME_COPY,
  COUNCIL_OFFICERS_WORDS,
  CONTROL_WORDS,
  can,
  moreLabel,
  nothingMatchesLine,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { InviteDialog } from "../directory/invite-dialog";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Symbol } from "@repo/ui/web/symbol";
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS, shellPage } from "../shell/pages";
import { useRecordBack, useSettleHere } from "../shell/place-address";
import { useShellAccess } from "../shell/use-shell-access";
import { useWindowForm } from "../shell/use-window-form";
import { Button } from "@repo/ui/web/button";
import { CopyEmailsButton } from "../ui/copy-emails-button";
import { Dialog } from "@repo/ui/web/dialog";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  Option,
  OptionGroup,
  OptionList,
  OptionNote,
} from "@repo/ui/web/option-list";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { ChapterPage } from "./chapter-page";
import { ChapterEmailDialog } from "./chapter-email-dialog";
import { CouncilOfficers } from "./council-officers";
import { useRouter } from "@repo/ui/web/page-move";

const tell = tellAs("chapters-page: line");

const PARAM = WEB_ADDRESS_PARAMS.councilChapters.chapter;

/**
 * A council's Chapters (#7695, #9148): the chapters asking to join, then the member chapters, each under its president's
 * name, then the invites still out. A row or a card opens that chapter beside
 * the list (`chapter-page.tsx`). The phone's:
 * `apps/mobile/frapp/council/chapters-screen.tsx`.
 *
 * Every council member reads the list. Only `council:chapters_manage`
 * invites, answers and suspends or removes, so a delegate sees the member
 * chapters alone. The council's school is said once, in the header (#8570).
 * A chapter shows its color and letters; its logo stays its own.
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
  const who = useCouncilChaptersAccess(access, chapter?.id);
  const { council, held, isCouncil, view } = who;
  const listed = useCouncilChapterList(who);
  const { query: chaptersQuery, officers } = listed;
  const invitesQuery = useCouncilChapterInvites({ enabled: view.invited });
  const [list, setList] = useState<CouncilChaptersList>("chapters");
  const onOfficers = view.officers && list === "officers";
  // What each press does is the phone's too (`useCouncilChapterSteps`).
  const steps = useCouncilChapterSteps({
    held,
    tell,
    // Its page goes with it, unless another has been opened since.
    onEnded: (id) => {
      if (new URLSearchParams(window.location.search).get(PARAM) === id)
        closeAddress([PARAM]);
    },
  });
  const { asking } = steps;
  const [picking, setPicking] = useState(false);
  const [invitingDelegates, setInvitingDelegates] = useState(false);

  // The chapter open beside the list.
  const single = useWindowForm() !== "wide";
  const asked = useSearchParams().get(PARAM);
  const openId = view.read ? asked : null;
  const open = (row: CouncilChapterRow) =>
    (openId ? replaceAddress : pushAddress)({ [PARAM]: row.chapter.id });
  const recordBack = useRecordBack({
    to: page.title,
    onBack: () => closeAddress([PARAM]),
  });
  const settle = useSettleHere();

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
      icon: "invite",
      onSelect: () => setInvitingDelegates(true),
    });
  }
  if (canOpenSettings) {
    more.push({
      label: COUNCIL_HOME_COPY.settings,
      icon: "settings",
      onSelect: () => router.push(PLACE_PATHS.chapterSettings),
    });
  }

  let body;
  if (onOfficers) {
    body = <CouncilOfficers list={officers} />;
  } else if (isCouncil && !view.read) {
    body = <EmptyLine line={COPY.noAccess} />;
  } else if (listed.coming) {
    // Each lands with a line under its name where its president is shown.
    const meta = who.coming || view.officers;
    body = (
      <Skeleton label={COPY.candidatesLoading}>
        <div className="fr:flex fr:flex-col fr:gap-1">
          <SkeletonRow lead="thing" size="compact" meta={meta} />
          <SkeletonRow lead="thing" size="compact" meta={meta} />
          <SkeletonRow lead="thing" size="compact" meta={meta} />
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
                  under={row.link.asked_by?.name}
                  day={chapterAskedDay(row.link)}
                  current={row.chapter.id === openId}
                  onOpen={() => open(row)}
                  action={
                    <>
                      <Button
                        label={COPY.accept}
                        says={`${COPY.accept}: ${row.chapter.name}`}
                        track={COPY.accept}
                        size="small"
                        pending={steps.busy(row)}
                        onClick={() => steps.accept(row)}
                      />
                      <IconButton
                        symbol="close"
                        size="small"
                        label={`${COPY.decline}: ${row.chapter.name}`}
                        word={COPY.decline}
                        track={COPY.decline}
                        disabled={steps.busy(row)}
                        onClick={() => steps.ask(row, "decline")}
                      />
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
                  under={listed.president(row)}
                  entries={steps.menu(row, who.canManage)}
                  current={row.chapter.id === openId}
                  onOpen={who.opens ? () => open(row) : undefined}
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
                      day={held ? null : chapterInviteDay(item.row.link)}
                      emphasis="read"
                      current={item.row.chapter.id === openId}
                      onOpen={() => open(item.row)}
                      action={
                        <IconButton
                          symbol="close"
                          size="small"
                          label={`${COPY.cancelInvite}: ${item.row.chapter.name}`}
                          word={COPY.cancelInvite}
                          disabled={steps.busy(item.row)}
                          onClick={() => steps.ask(item.row, "cancel")}
                        />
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

  const record = openId ? (
    <ChapterPage
      key={openId}
      chapterId={openId}
      who={who}
      steps={steps}
      onClose={recordBack.onBack}
      back={single ? recordBack : undefined}
    />
  ) : null;

  return (
    <>
      {/* In a narrow window the chapter takes the page. */}
      {single && record ? null : (
        <Pane
          width="fill"
          onClickCapture={settle}
          className={record ? "fr:max-w-pane-narrow" : undefined}
        >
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
                    <Button
                      label={COPY.invite}
                      variant="main"
                      pending={steps.inviting}
                    />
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
      )}
      {record}
      <Dialog
        track="chapters-page: title"
        open={asking !== null}
        onOpenChange={(open) => !open && steps.dismiss()}
        title={asking ? asking.words.title(asking.name) : ""}
        actions={
          <>
            <Button label={CONTROL_WORDS.cancel} onClick={steps.dismiss} />
            <Button
              label={asking?.words.confirm ?? ""}
              variant="danger"
              track="Confirm chapter step"
              onClick={steps.confirm}
            />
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

/**
 * One chapter: its mark, its name over its president's, "Suspended" beside it
 * for a suspended member, and what can be done.
 */
function ChapterRow({
  row,
  busy,
  under,
  day,
  action,
  entries,
  emphasis,
  current,
  onOpen,
}: {
  row: CouncilChapterRow;
  busy: boolean;
  /** Who leads it, or who asked for it. */
  under?: string;
  /** The day it asked or was invited, while that waits. */
  day?: string | null;
  action?: React.ReactNode;
  /** The row's "..." entries; none draws no "...". */
  entries: readonly MenuEntry[];
  emphasis?: "read";
  current: boolean;
  /** Left out where the viewer may read nothing more of it. */
  onOpen?: () => void;
}) {
  const { name } = row.chapter;
  const standing = councilChapterStanding(row);
  return (
    <Row
      size="compact"
      lead={<ChapterMark {...markOf(row.chapter)} size="wide" />}
      title={
        standing ? (
          // The word drops under the name where both don't fit, so the name
          // is never what gives way.
          <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3">
            <span className="fr:max-w-full fr:truncate">{name}</span>
            <span className="fr:flex fr:min-w-0 fr:max-w-full fr:items-center fr:gap-1.5 fr:text-meta fr:font-semibold fr:text-warn">
              <Symbol name="block" size="small" />
              <span className="fr:truncate">{standing}</span>
            </span>
          </span>
        ) : (
          name
        )
      }
      label={standing ? `${name}, ${standing}` : undefined}
      meta={under}
      emphasis={emphasis}
      track="Open chapter"
      current={current}
      onOpen={onOpen}
      trailingFolds={action !== undefined}
      // The "..."'s entries on a right click too, as the phone's long press.
      menu={entries}
      menuLabel={moreLabel(name)}
      trailing={
        action || entries.length > 0 ? (
          <span
            className="fr:flex fr:items-center fr:gap-1"
            aria-busy={busy ? true : undefined}
          >
            {day ? (
              <span className="fr:mr-1 fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
                {day}
              </span>
            ) : null}
            {action}
            {entries.length > 0 ? (
              <MoreMenu label={moreLabel(name)} entries={entries} />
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
  const { name } = invite.chapter;
  const busy = steps.busy(invite);
  const cancel = () => steps.cancel(invite);
  const onFrapp = invite.chapter_id !== null;
  const entries: MenuEntry[] = onFrapp
    ? []
    : [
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
  const day = held ? null : chapterInviteDay(invite);
  return (
    <Row
      size="compact"
      lead={<ChapterMark {...markOf(invite.chapter)} size="wide" />}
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
                label={COPY.sendInvite}
                size="small"
                pending={busy}
                says={`${COPY.sendInvite}: ${name}`}
                onClick={() => steps.inviteNow(invite)}
              />
              <IconButton
                symbol="close"
                size="small"
                label={`${COPY.cancelInvite}: ${name}`}
                word={COPY.cancelInvite}
                disabled={busy}
                onClick={cancel}
              />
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
        <OptionNote line={status} />
      ) : (
        <OptionList
          label={COPY.invite}
          search={{
            value: query,
            onChange: setQuery,
            placeholder: COPY.findChapter,
          }}
        >
          {missing ? <OptionNote line={missing} /> : null}
          {groups.length === 0 ? (
            <OptionNote line={nothingMatchesLine(query)} />
          ) : null}
          {groups.map((group) => (
            <OptionGroup key={group.heading} heading={group.heading}>
              {group.items.map((item) => (
                <Option
                  key={item.value}
                  value={item.value}
                  onPick={() => {
                    onOpenChange(false);
                    setQuery("");
                    onPick(item);
                  }}
                  lead={<ChapterMark {...markOf(item.chapter)} size="wide" />}
                  label={item.chapter.name}
                  detail={chapterListingLine(item.chapter)}
                />
              ))}
            </OptionGroup>
          ))}
        </OptionList>
      )}
    </Popover>
  );
}
