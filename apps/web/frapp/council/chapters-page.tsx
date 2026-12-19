"use client";

import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  affiliationErrorCopy,
  chapterListingLine,
  chapterSettingsPages,
  groupCouncilChapters,
  useCouncil,
  useCouncilChapters,
  useCouncilInviteCandidates,
  useCurrentChapter,
  useDecideCouncilChapter,
  useInviteChapter,
  useSettingsPages,
  type CouncilChapterRow,
  type InviteCandidate,
} from "@repo/hooks";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_HOME_COPY,
  CONTROL_WORDS,
  can,
  councilLinkLabel,
  moreLabel,
  nothingMatchesLine,
  type CouncilLinkDecision,
} from "@repo/validation";
import { InviteDialog } from "../directory/invite-dialog";
import { S } from "../ui/symbol";
import { councilIdentity } from "./council-identity";
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS, shellPage } from "../shell/pages";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OPTION_SEARCH_CLASS,
} from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * A step the council is about to take on a chapter, asked first: suspend or
 * remove a member, decline a request, cancel an invite.
 */
type Asking = {
  row: CouncilChapterRow;
  step: "suspend" | "remove" | "decline" | "cancel";
};

/** What each asked step sends, its question, its line and its button. */
const ASKED: Record<
  Asking["step"],
  {
    to: CouncilLinkDecision;
    title: (name: string) => string;
    line: string;
    confirm: string;
  }
> = {
  suspend: {
    to: "suspended",
    title: COPY.suspendTitle,
    line: COPY.suspendBody,
    confirm: COPY.suspend,
  },
  remove: {
    to: "ended",
    title: COPY.removeTitle,
    line: COPY.removeBody,
    confirm: COPY.remove,
  },
  decline: {
    to: "declined",
    title: COPY.declineTitle,
    line: COPY.declineBody,
    confirm: COPY.decline,
  },
  cancel: {
    to: "ended",
    title: COPY.cancelInviteTitle,
    line: COPY.cancelInviteBody,
    confirm: COPY.cancelInvite,
  },
};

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
 * holding one item (#7900). Slack Connect's invitations, GitHub's
 * organization membership requests and Discord's server members lay out who
 * is waiting, who is in and who was invited the same way.
 *
 * Each chapter shows by its public listing only, name, kind and school: a
 * council never reads a chapter's data (#4068 decision 11). Every council
 * member reads the list (`members:view`); only `council:chapters_manage`
 * invites, answers and suspends or removes, so a delegate sees the member
 * chapters alone. The header's "..." holds Invite delegates (the
 * Directory's own invite dialog) and Council settings, each for whoever can
 * use it.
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
  // Held until the space is known to be a council, so a chapter's typed
  // visit never sends a read the API refuses before the gate moves it on.
  const chaptersQuery = useCouncilChapters({
    enabled: isCouncil && can("members:view", permissions),
  });
  const chapter = useCurrentChapter().data as
    | {
        id?: string;
        name?: string;
        council_type?: unknown;
        university?: string;
      }
    | undefined;
  const { data: council } = useCouncil(chapter?.id, { enabled: isCouncil });
  const decide = useDecideCouncilChapter();
  const invite = useInviteChapter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [invitingDelegates, setInvitingDelegates] = useState(false);

  const sets = useMemo(
    () => groupCouncilChapters(chaptersQuery.data ?? []),
    [chaptersQuery.data],
  );

  async function run(
    key: string,
    step: () => Promise<unknown>,
    fallback: string,
  ) {
    setBusyId(key);
    try {
      await step();
    } catch (error) {
      toast({
        line: affiliationErrorCopy(error, fallback),
        track: "chapters-page: affiliation error copy",
      });
    } finally {
      setBusyId(null);
    }
  }

  const decideLink = (row: CouncilChapterRow, status: CouncilLinkDecision) =>
    run(
      row.link.id,
      () => decide.mutateAsync({ linkId: row.link.id, status }),
      COPY.actionFailed,
    );

  const name = council?.name ?? chapter?.name ?? "";
  const { typeName, school } = councilIdentity(council, chapter);
  const meta = [name, typeName, school]
    .filter((part, index, all) => !!part && all.indexOf(part) === index)
    .join(" · ");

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

  const nothing =
    sets.members.length === 0 &&
    (!canManage || (sets.requests.length === 0 && sets.invited.length === 0));

  let body;
  if (chaptersQuery.isPending) {
    body = (
      <Skeleton label={COPY.candidatesLoading}>
        <div className="fr:flex fr:flex-col fr:gap-1">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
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
        {canManage && sets.requests.length > 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader title={COPY.requests} count={sets.requests.length} />
            <Group>
              {sets.requests.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  busy={busyId === row.link.id}
                  action={
                    <>
                      <Button
                        size="small"
                        pending={busyId === row.link.id}
                        aria-label={`${COPY.accept}: ${row.chapter.name}`}
                        onClick={() => void decideLink(row, "accepted")}
                      >
                        {COPY.accept}
                      </Button>
                      {/* One rare step: a quiet button that asks first,
                          never a "..." holding one item (#7900). */}
                      <IconButton
                        size="small"
                        label={`${COPY.decline}: ${row.chapter.name}`}
                        word={COPY.decline}
                        disabled={busyId === row.link.id}
                        onClick={() => setAsking({ row, step: "decline" })}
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

        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={COPY.members}
            count={sets.members.length > 0 ? sets.members.length : undefined}
          />
          {sets.members.length === 0 ? (
            <EmptyLine>
              {COPY.empty}.{nothing && canManage ? ` ${COPY.emptyBody}` : null}
            </EmptyLine>
          ) : (
            <Group>
              {sets.members.map((row) => {
                const suspended = row.link.status === "suspended";
                return (
                  <ChapterRow
                    key={row.link.id}
                    row={row}
                    busy={busyId === row.link.id}
                    status={
                      suspended
                        ? councilLinkLabel(
                            row.link.status,
                            row.link.proposed_by_side,
                          )
                        : null
                    }
                    entries={
                      canManage
                        ? [
                            suspended
                              ? {
                                  label: COPY.reinstate,
                                  icon: <S.retry aria-hidden="true" />,
                                  onSelect: () =>
                                    void decideLink(row, "accepted"),
                                }
                              : {
                                  label: COPY.suspend,
                                  icon: <S.block aria-hidden="true" />,
                                  onSelect: () =>
                                    setAsking({ row, step: "suspend" }),
                                },
                            "separator",
                            {
                              label: COPY.remove,
                              icon: <S.close aria-hidden="true" />,
                              danger: true,
                              onSelect: () =>
                                setAsking({ row, step: "remove" }),
                            },
                          ]
                        : []
                    }
                  />
                );
              })}
            </Group>
          )}
        </section>

        {canManage && sets.invited.length > 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader title={COPY.invited} count={sets.invited.length} />
            <Group>
              {sets.invited.map((row) => (
                <ChapterRow
                  key={row.link.id}
                  row={row}
                  busy={busyId === row.link.id}
                  emphasis="read"
                  action={
                    <IconButton
                      size="small"
                      label={`${COPY.cancelInvite}: ${row.chapter.name}`}
                      word={COPY.cancelInvite}
                      disabled={busyId === row.link.id}
                      onClick={() => setAsking({ row, step: "cancel" })}
                    >
                      <S.close aria-hidden="true" />
                    </IconButton>
                  }
                  entries={[]}
                />
              ))}
            </Group>
          </section>
        ) : null}

        {canManage && council && !council.verified ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {COPY.unverified}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <>
      <Pane>
        <PaneHeader
          title={page.title}
          meta={meta || undefined}
          action={
            canManage && isCouncil ? (
              <InviteChapterPicker
                busy={invite.isPending}
                onPick={(candidate) =>
                  void run(
                    candidate.chapter.id,
                    () => invite.mutateAsync(candidate.chapter.id),
                    COPY.inviteFailed,
                  )
                }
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
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking ? ASKED[asking.step].title(asking.row.chapter.name) : ""}
        line={asking ? ASKED[asking.step].line : undefined}
        actions={
          <>
            <Button onClick={() => setAsking(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!asking) return;
                const { row, step } = asking;
                setAsking(null);
                void decideLink(row, ASKED[step].to);
              }}
            >
              {asking ? ASKED[asking.step].confirm : ""}
            </Button>
          </>
        }
      />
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

/** One chapter: its mark, its name, its public listing, and what can be done. */
function ChapterRow({
  row,
  busy,
  status = null,
  action,
  entries,
  emphasis,
}: {
  row: CouncilChapterRow;
  busy: boolean;
  /** "Suspended", beside the listing. */
  status?: string | null;
  action?: React.ReactNode;
  /** The row's "..." entries; none draws no "...". */
  entries: readonly MenuEntry[];
  emphasis?: "read";
}) {
  const listing = chapterListingLine(row.chapter);
  const meta = [listing || null, status].filter(Boolean).join(" · ");
  return (
    <Row
      lead={<Face name={row.chapter.name} shape="thing" size="medium" />}
      title={row.chapter.name}
      meta={meta || undefined}
      emphasis={emphasis}
      trailing={
        action || entries.length > 0 ? (
          <span
            className="fr:flex fr:items-center fr:gap-1"
            aria-busy={busy ? true : undefined}
          >
            {action}
            {entries.length > 0 ? (
              <MoreMenu
                label={moreLabel(row.chapter.name)}
                entries={busy ? [] : entries}
              />
            ) : null}
          </span>
        ) : undefined
      }
    />
  );
}

/**
 * Invite a chapter: the header's main action, a list of the chapters at the
 * council's school it can invite, suggested ones (the council type's
 * archetypes) first, with a search line. Drawn only for someone who can
 * invite, so only they read the list.
 */
function InviteChapterPicker({
  busy,
  onPick,
}: {
  busy: boolean;
  onPick: (candidate: InviteCandidate) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const candidates = useCouncilInviteCandidates({ enabled: open });
  const items = candidates.data ?? [];
  const shown = items.filter((item) =>
    optionMatchesSearch({ label: item.chapter.name }, query),
  );
  const groups = [
    { heading: COPY.offered, items: shown.filter((item) => item.offered) },
    { heading: COPY.others, items: shown.filter((item) => !item.offered) },
  ].filter((group) => group.items.length > 0);
  const status = candidates.isPending
    ? COPY.candidatesLoading
    : candidates.isError && !candidates.data
      ? COPY.candidatesFailed
      : items.length === 0
        ? COPY.noCandidates
        : null;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      align="end"
      width="content"
      padded={false}
      label={COPY.invite}
      className="fr:min-w-menu"
      trigger={
        <Button variant="main" pending={busy}>
          {COPY.invite}
        </Button>
      }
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
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder={COPY.findChapter}
            className={OPTION_SEARCH_CLASS}
          />
          <Command.List className={OPTION_LIST_CLASS}>
            <Command.Empty className={OPTION_EMPTY_CLASS}>
              {nothingMatchesLine(query)}
            </Command.Empty>
            {groups.map((group) => (
              <Command.Group
                key={group.heading}
                heading={group.heading}
                className="fr:[&_[cmdk-group-heading]]:px-2.5 fr:[&_[cmdk-group-heading]]:pt-2 fr:[&_[cmdk-group-heading]]:pb-1 fr:[&_[cmdk-group-heading]]:text-meta fr:[&_[cmdk-group-heading]]:text-text-muted"
              >
                {group.items.map((item) => (
                  <Command.Item
                    key={item.chapter.id}
                    value={item.chapter.id}
                    onSelect={() => {
                      setOpen(false);
                      setQuery("");
                      onPick(item);
                    }}
                    className={OPTION_ROW_CLASS}
                  >
                    <Face name={item.chapter.name} shape="thing" size="small" />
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
