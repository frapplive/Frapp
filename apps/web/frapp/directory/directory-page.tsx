"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { UserPlus } from "lucide-react";
import {
  DIRECTORY_WORDS as WORDS,
  drawsRank,
  rankSpoken,
  tieWords,
  sortAddressValue,
  useDirectory,
  useMemberDisplayNames,
  type Directory,
  type DirectoryList,
  type DirectoryRow,
} from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { useChapterModules } from "../chat/chapter-modules";
import { lit } from "../chat/search-pane";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useWindowForm } from "../shell/use-window-form";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { FilterButton, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import {
  GiveRoleBar,
  useGiveRoleMode,
  type GiveRoleMode,
} from "./give-role-mode";
import { InviteDialog } from "./invite-dialog";
import { InvitedList } from "./invited-list";
import { ProfilePane } from "../profile/profile-pane";
import { MemberPane } from "./member-pane";
import { OfficeList } from "./office-list";

const P = WEB_ADDRESS_PARAMS.members;

/** A member's answer in the give-a-role mode: given in green, refused or broken in red. */
const OUTCOME_CLASSES = {
  given: "fr:text-ok",
  held: "fr:text-text-muted",
  refused: "fr:text-bad",
  failed: "fr:text-bad",
} as const;

/**
 * The Directory in the new look (#6454, 3D2 to 3D4; boards R8Dir, R8Office,
 * R8Member, R8Bulk, R8Exec, R15Directory). Under More on web.
 *
 * One list of the chapter. The header holds the lists (Actives, Alumni, and
 * Invited for someone who can invite), Invite, and the rare "Give a role to
 * several" behind "...". Under it, as the boards draw it, the always-on
 * search, the one sort picker that also groups (name, office, pledge class,
 * most points, most service hours; class year for alumni) and the one
 * Filter button; filters that are on show as chips you can take off.
 *
 * A member opens beside the list at `?member=<userId>`, as today's
 * Directory addresses them (R8Member: where the chat sits, so going down the
 * list is one click each); in a narrow window the member takes the page with
 * a back crumb. The list is `?tab=` and the sort `?sort=`, so Back, a reload
 * and a shared link land on them. Everything the list reads, and the order
 * it draws, is `useDirectory` (`@repo/hooks`), which the phone's Directory
 * reads too.
 */
export function DirectoryPage({ own = false }: { own?: boolean } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const single = useWindowForm() !== "wide";
  const page = shellPage(PLACE_PATHS.directory);
  const modules = useChapterModules();
  const ready = modules.status === "ready";
  const tab = params.get(P.tab);
  const asked: DirectoryList =
    tab === "alumni" ? "alumni" : tab === "invited" ? "invited" : "actives";
  const dir = useDirectory({
    // Invited only for someone who can invite: the hook opens anyone else's
    // link to it on Actives, with Actives' sorts and filters.
    list: asked,
    sort: params.get(P.sort),
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
  });
  const { list } = dir;
  const [inviting, setInviting] = useState(false);
  const mode = useGiveRoleMode(dir);

  // Your Profile (#7437) is this page at `/profile`, with your own pane
  // open beside the list (R9bBeside); opening anyone else goes to the
  // Directory's address for them, and closing yours leaves the list.
  const openId = own ? dir.viewerId : params.get(P.member);
  const openMember = (userId: string) => {
    if (own) {
      if (userId !== dir.viewerId) {
        router.push(
          `${PLACE_PATHS.directory}?${P.member}=${encodeURIComponent(userId)}`,
        );
      }
      return;
    }
    // Opening one over another replaces it, so Back closes the pane rather
    // than walking through every member looked at.
    const changes = { [P.member]: userId };
    if (openId) replaceAddress(changes);
    else pushAddress(changes);
  };
  const closeMember = () =>
    own ? router.push(PLACE_PATHS.directory) : closeAddress([P.member]);
  const setList = (next: DirectoryList) => {
    mode.leave();
    replaceAddress({
      [P.tab]: next === "actives" ? null : next,
      [P.sort]: null,
    });
  };
  const setSort = (next: string) =>
    replaceAddress({
      [P.sort]: next === "name:asc" ? null : sortAddressValue(next),
    });

  const gone = useGoneAfterRecheck(openId, dir.read, (rows, id) =>
    rows.some((member) => member.user_id === id),
  );

  const views: { value: DirectoryList; label: string; count: number }[] = [
    {
      value: "actives",
      label: dir.council ? WORDS.members : WORDS.actives,
      count: dir.counts.actives,
    },
    ...(dir.council
      ? []
      : [
          {
            value: "alumni" as const,
            label: WORDS.alumni,
            count: dir.counts.alumni,
          },
        ]),
    ...(dir.can.invite
      ? [
          {
            value: "invited" as const,
            label: WORDS.invited,
            count: dir.counts.invited,
          },
        ]
      : []),
  ];

  const member =
    openId && dir.status === "ready" ? (
      openId === dir.viewerId ? (
        <ProfilePane
          key="own"
          dir={dir}
          onClose={closeMember}
          back={single ? { to: WORDS.title, onBack: closeMember } : undefined}
        />
      ) : (
        <MemberPane
          key={openId}
          userId={openId}
          dir={dir}
          gone={gone}
          onOpenMember={openMember}
          onClose={closeMember}
          back={single ? { to: WORDS.title, onBack: closeMember } : undefined}
        />
      )
    ) : null;

  const invite = dir.can.invite ? (
    <InviteDialog
      open={inviting}
      onOpenChange={setInviting}
      chapterName={dir.chapterName}
    />
  ) : null;

  if (single && member) {
    return (
      <>
        {member}
        {invite}
      </>
    );
  }

  return (
    <>
      <Pane width={member ? "narrow" : "fill"}>
        {mode.on ? (
          <GiveRoleBar mode={mode} dir={dir} />
        ) : (
          <PaneHeader
            title={WORDS.title}
            views={
              // A council that can't invite has the one list: no switch.
              views.length > 1 ? (
                <ViewSwitch
                  label={WORDS.lists}
                  views={views}
                  value={list}
                  onChange={setList}
                />
              ) : undefined
            }
            action={
              dir.can.invite ? (
                <Button
                  variant="main"
                  size="small"
                  onClick={() => setInviting(true)}
                >
                  {WORDS.invite}
                </Button>
              ) : undefined
            }
            more={
              dir.can.giveRole && list !== "invited"
                ? [
                    {
                      label: WORDS.giveRoleToSeveral,
                      icon: <UserPlus />,
                      onSelect: mode.enter,
                    },
                  ]
                : undefined
            }
            onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
          />
        )}
        <PaneBody>
          {list === "invited" ? (
            <InvitedList dir={dir} />
          ) : (
            <ListBody
              dir={dir}
              list={list}
              mode={mode}
              openId={openId}
              onOpen={openMember}
              onSort={setSort}
              onInvite={dir.can.invite ? () => setInviting(true) : undefined}
            />
          )}
        </PaneBody>
      </Pane>
      {member}
      {invite}
    </>
  );
}

/** Search, sort and filter, then the list the sort draws. */
function ListBody({
  dir,
  list,
  mode,
  openId,
  onOpen,
  onSort,
  onInvite,
}: {
  dir: Directory;
  list: Exclude<DirectoryList, "invited">;
  mode: GiveRoleMode;
  openId: string | null;
  onOpen: (userId: string) => void;
  onSort: (sort: string) => void;
  onInvite?: () => void;
}) {
  const count = list === "alumni" ? dir.counts.alumni : dir.counts.actives;
  const tools = (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <div className="fr:flex fr:items-center fr:gap-2.5">
        <SearchField
          size="base"
          value={dir.search.query}
          onChange={dir.search.setQuery}
          placeholder={
            list === "alumni"
              ? WORDS.searchAlumni(count)
              : WORDS.searchActives(count)
          }
          className="fr:min-w-0 fr:flex-1"
        />
        {dir.sortOptions.length > 1 && !dir.search.on ? (
          <Picker
            label={WORDS.sortBy}
            value={dir.sort}
            onChange={onSort}
            options={dir.sortOptions.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            says={(option) =>
              dir.sortOptions.find((o) => o.value === option.value)?.says ??
              option.label
            }
            align="end"
          />
        ) : null}
        {dir.filters.length > 0 && !dir.search.on ? (
          <FilterButton count={dir.filterCount}>
            <FilterRowsBody filters={dir.filters} />
            <div className="fr:mt-3 fr:flex fr:items-center fr:justify-between fr:border-t fr:border-line fr:pt-3 fr:text-meta fr:text-text-muted">
              <span>{WORDS.shownOf(dir.shown, dir.total)}</span>
              {dir.filterCount > 0 ? (
                <LinkButton size="meta" onClick={dir.clearFilters}>
                  {WORDS.clear}
                </LinkButton>
              ) : null}
            </div>
          </FilterButton>
        ) : null}
      </div>
      {!dir.search.on && dir.filterCount > 0 ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
          <ActiveFilterChips filters={dir.filters} />
          <span className="fr:text-meta fr:text-text-muted">
            {WORDS.shownOf(dir.shown, dir.total)}
          </span>
        </div>
      ) : null}
    </div>
  );

  let body: ReactNode;
  if (dir.status === "error") {
    body = (
      <ErrorCard title={WORDS.cantLoad} error={dir.error} onRetry={dir.retry} />
    );
  } else if (dir.status === "loading") {
    body = <ListSkeleton />;
  } else if (dir.search.on) {
    body = (
      <SearchResults
        dir={dir}
        openId={openId}
        onOpen={onOpen}
        onInvite={onInvite}
      />
    );
  } else if (dir.total === 0) {
    body = (
      <EmptyLine
        action={
          onInvite && list === "actives" ? (
            <Button size="small" onClick={onInvite}>
              {WORDS.inviteSomeone}
            </Button>
          ) : undefined
        }
      >
        {list === "alumni" ? WORDS.noAlumni : WORDS.noActives}
      </EmptyLine>
    );
  } else if (dir.shown === 0) {
    body = <EmptyLine>{WORDS.noMatch}</EmptyLine>;
  } else if (mode.on) {
    body = (
      <MemberRows rows={dir.rows} openId={null} onOpen={onOpen} mode={mode} />
    );
  } else if (dir.standing?.isError) {
    body = <ErrorCard title={WORDS.cantLoad} onRetry={dir.standing.retry} />;
  } else if (dir.standing?.isLoading) {
    body = <ListSkeleton />;
  } else if (dir.sort === "office") {
    body = (
      <OfficeList
        sections={dir.offices}
        onOpen={onOpen}
        onShowRole={(roleId) => {
          dir.showRole(roleId);
          onSort("name:asc");
        }}
      />
    );
  } else if (dir.classSections.length > 0) {
    body = dir.classSections.map((section) => (
      <section key={section.key} className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={section.title} count={section.rows.length} />
        <MemberRows
          rows={section.rows}
          openId={openId}
          onOpen={onOpen}
          ranked={list === "actives"}
        />
      </section>
    ));
  } else {
    body = (
      <MemberRows
        rows={dir.rows}
        openId={openId}
        onOpen={onOpen}
        ranked={dir.standing !== null}
      />
    );
  }

  return (
    <>
      {tools}
      {body}
    </>
  );
}

/**
 * A search that looks through actives and alumni at once (R15Directory), in
 * two short lists with the match lit. Nothing found says what it looked
 * through, and offers Invite someone to someone who can invite.
 */
function SearchResults({
  dir,
  openId,
  onOpen,
  onInvite,
}: {
  dir: Directory;
  openId: string | null;
  onOpen: (userId: string) => void;
  onInvite?: () => void;
}) {
  const { search } = dir;
  if (search.isError) {
    return <ErrorCard title={WORDS.cantLoad} onRetry={search.retry} />;
  }
  if (search.loading && search.actives.length + search.alumni.length === 0) {
    return <ListSkeleton />;
  }
  if (search.actives.length + search.alumni.length === 0) {
    return (
      <EmptyLine
        action={
          onInvite ? (
            <Button size="small" onClick={onInvite}>
              {WORDS.inviteSomeone}
            </Button>
          ) : undefined
        }
      >
        <span className="fr:block fr:font-semibold fr:text-text">
          {WORDS.nobodyNamed(search.query.trim())}
        </span>
        <span className="fr:block">
          {WORDS.lookedThrough(
            dir.counts.actives,
            dir.council ? null : dir.counts.alumni,
          )}
        </span>
      </EmptyLine>
    );
  }
  return (
    <>
      {search.actives.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={dir.council ? WORDS.members : WORDS.actives}
            count={search.actives.length}
          />
          <MemberRows
            rows={search.actives}
            openId={openId}
            onOpen={onOpen}
            words={search.words}
          />
        </section>
      ) : null}
      {search.alumni.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.alumni} count={search.alumni.length} />
          <MemberRows
            rows={search.alumni}
            openId={openId}
            onOpen={onOpen}
            words={search.words}
          />
        </section>
      ) : null}
    </>
  );
}

/**
 * A group of member rows (R8Dir): a face, the name and one line. A member
 * still setting up wears the yellow waiting symbol, its word on hover. Under
 * a ranking the place leads, drawn once for a shared place, and the total
 * ends the row; the viewer's own row is marked. In the give-a-role mode each
 * row has its box, and the answer for that member once a role was given.
 */
export function MemberRows({
  rows,
  openId,
  onOpen,
  ranked = false,
  words = [],
  mode,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (userId: string) => void;
  ranked?: boolean;
  words?: readonly string[];
  mode?: GiveRoleMode;
}) {
  const faces = useMemberDisplayNames();
  return (
    <Group aria-label={WORDS.title}>
      {rows.map((row, index) => {
        const userId = row.member.user_id;
        const draws =
          ranked && drawsRank(row.rank, rows[index - 1]?.rank ?? null);
        const spoken = ranked ? rankSpoken(row.rank, row.tied) : null;
        const tie = ranked && draws ? tieWords(row.tied) : null;
        const result = mode?.resultOf(row.member.id) ?? null;
        const face = (
          <Face
            name={row.name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
          />
        );
        return (
          <Row
            key={userId}
            current={openId === userId || (ranked && row.own)}
            lead={
              mode ? (
                // R8Bulk keeps the face beside the box, so a name is still
                // found by its face while choosing.
                <span className="fr:flex fr:items-center fr:gap-3">
                  {mode.checkbox(row)}
                  {face}
                </span>
              ) : ranked ? (
                <span className="fr:flex fr:items-center fr:gap-3">
                  <span
                    aria-hidden="true"
                    className="fr:min-w-control-small fr:text-right fr:text-meta fr:text-text-muted fr:tabular-nums"
                  >
                    {draws ? row.rank : ""}
                  </span>
                  {face}
                </span>
              ) : (
                face
              )
            }
            title={
              <>
                {words.length > 0 ? lit(row.name, words, true) : row.name}
                {spoken ? <span className="fr:sr-only">, {spoken}</span> : null}
              </>
            }
            meta={
              result ? (
                <span className={OUTCOME_CLASSES[result.outcome]}>
                  {result.line}
                </span>
              ) : row.lineReady ? (
                (row.line ?? undefined)
              ) : (
                <SkeletonLine size="meta" width="short" />
              )
            }
            trailing={
              row.pending ? (
                <StatusSymbol status="waiting" word={WORDS.pending} />
              ) : ranked && row.figure ? (
                <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
                  {tie ? `${tie} · ` : ""}
                  {row.figure}
                </span>
              ) : undefined
            }
            onOpen={mode ? () => mode.toggle(row) : () => onOpen(userId)}
          />
        );
      })}
    </Group>
  );
}

function ListSkeleton() {
  return (
    <Skeleton label={WORDS.loading}>
      <SkeletonRow lead="person" />
      <SkeletonRow lead="person" />
      <SkeletonRow lead="person" />
      <SkeletonRow lead="person" />
    </Skeleton>
  );
}
