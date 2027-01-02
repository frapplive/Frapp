"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  DIRECTORY_ORDER_SORT,
  DIRECTORY_WORDS as WORDS,
  directoryHeader,
  sortAddressValue,
  useDirectory,
  type Directory,
  type DirectoryHeaderItem,
  directoryListAsked,
  type DirectoryList,
  type DirectoryRow,
} from "@repo/hooks";
import {
  directoryColumns,
  directoryModulesOn,
  directorySearchWords,
  directoryViews,
} from "@repo/hooks/directory-views";
import { useOpenWhenAsked } from "@repo/hooks/use-open-when-asked";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useChapterModules } from "../chat/chapter-modules";
import { hangCard, useCardToHang, useOpenCard } from "../shell/box";
import { INVITE_PATH, memberAddress, PAGE_PATHS } from "../shell/pages";
import {
  useAddress,
  useCameBack,
  useOpenId,
  useOpenRecord,
} from "../shell/use-address";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import type { MenuEntry } from "@repo/ui/web/menu";
import { useElementWidth } from "../ui/element-width";
import { FilterButton, PANE_TIGHT_WIDTH, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Picker } from "@repo/ui/web/picker";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ViewSwitch } from "@repo/ui/web/segments";
import { ErrorCard } from "@repo/ui/web/error-card";
import { CopyEmailsButton } from "../ui/copy-emails-button";
import { AskedToJoin } from "./asked-to-join";
import { DirectoryBars } from "./directory-bars";
import {
  GiveRoleBar,
  useGiveRoleMode,
  type GiveRoleMode,
} from "./give-role-mode";
import { InvitedList } from "./invited-list";
import { useMyLinkItem } from "./my-link";
import { SchoolSection } from "../council/school-section";
import { MemberRows, type MemberColumns } from "./member-rows";
import { OfficeList } from "./office-list";
import { OfficerTiles } from "./officer-tiles";
import { OrderView } from "./order-view";
import { useDirectoryRowMenu } from "./row-menu";
import { CopyButton } from "@repo/ui/web/copy-button";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

const P = WEB_ADDRESS_PARAMS.members;

/**
 * The Directory in the new look (#6454, 3D2 to 3D4; boards R8Dir, R8Office,
 * R8Member, R8Bulk, R8Exec, R15Directory). Under More on web.
 *
 * One list of the chapter. The header holds the lists (Actives, Alumni, and
 * Invited for someone who can invite), Invite on Actives, and the rarer
 * things (My link, Give a role to several, Invite off Actives) behind "...",
 * or as one icon button when there is only one (`directoryHeader`, #7898
 * row 13). A row's right-click holds Message, Roles and Block
 * (`useDirectoryRowMenu`, row 7). Under it, as the boards draw it, the always-on
 * search, the one sort picker that also groups (name, office, pledge class,
 * most points, most service hours; class year for alumni) and the one
 * Filter button; filters that are on show as chips you can take off.
 *
 * The chapter's officers lead the plain list as a row of faces, their office
 * under each, then everyone else (#9146). A council's has who asked to join
 * over them, for someone who can answer (`asked-to-join.tsx`).
 *
 * A member opens as their card, hung from the row that was pressed (one
 * card, no full profile; `member-popout.tsx`), so going down
 * the list is still one click each, and the same row closes it. A link from
 * outside opens it under the member's row, or under the search when the list
 * doesn't show them. Your own row opens your Profile at the side. The list is
 * `?tab=`, the sort `?sort=` and an office opened in it `?office=`, so Back, a
 * reload and a shared link land on them. Everything the list reads, and the order
 * it draws, is `useDirectory` (`@repo/hooks`), which the phone's Directory
 * reads too.
 */
export function DirectoryPage() {
  const router = useRouter();
  const params = useSearchParams();
  const address = useAddress();
  const modules = useChapterModules();
  const tab = params.get(P.tab);
  // Who asked to join is over the members, so its notice and its email open
  // that list, wherever the page was left.
  const asks = params.get(ONE_SHOT_ADDRESS_PARAMS.asks) !== null;
  const asked = asks ? "actives" : (directoryListAsked(tab) ?? "actives");
  // A link to a list or an order shows it whole: no search or filter left
  // from before stands over it.
  const cameBack = useCameBack();
  const dir = useDirectory({
    // Invited only for someone who can invite: the hook opens anyone else's
    // link to it on Actives, with Actives' sorts and filters.
    list: asked,
    sort: params.get(P.sort),
    ...directoryModulesOn(modules),
    keep: "directory",
    whole: asks || (!cameBack && (tab !== null || params.get(P.sort) !== null)),
  });
  const { list } = dir;
  const invite = () => router.push(INVITE_PATH);
  const mode = useGiveRoleMode(dir);
  // Pressed with the page already open, too, over what was typed since.
  useOpenWhenAsked(
    asks,
    () => {
      mode.leave();
      dir.search.setQuery("");
      dir.clearFilters();
    },
    () =>
      address.replace({ [ONE_SHOT_ADDRESS_PARAMS.asks]: null, [P.tab]: null }),
  );

  const card = useOpenCard();
  const pointsOf = useOpenId("member-points");
  const ownOpen = useOpenRecord()?.kind === "profile";
  const openId = card?.userId ?? pointsOf ?? (ownOpen ? dir.viewerId : null);
  const openMember = (userId: string) =>
    router.push(
      userId === dir.viewerId ? PAGE_PATHS.profile : memberAddress(userId),
    );
  const setList = (next: DirectoryList) => {
    mode.leave();
    address.replace({
      [P.tab]: next === "actives" ? null : next,
      [P.sort]: null,
      [P.office]: null,
    });
  };
  const setSort = (next: string) =>
    address.replace({
      [P.sort]: next === "name:asc" ? null : sortAddressValue(next),
      [P.office]: null,
    });
  // One office at a time, so Back closes it rather than walking through each.
  const office = params.get(P.office);
  const unfold = (roleId: string) => {
    if (roleId === office) address.close([P.office]);
    else address[office ? "replace" : "push"]({ [P.office]: roleId });
  };

  const views = directoryViews(dir);
  const myLink = useMyLinkItem(dir.can.invite);
  const rowMenu = useDirectoryRowMenu(dir);
  const head = directoryHeader({
    list,
    canInvite: dir.can.invite,
    canGiveRole: dir.can.giveRole,
    canCopyEmails: dir.can.copyEmails,
    hasMyLink: myLink !== null,
  });
  const headItem = (item: DirectoryHeaderItem) => {
    switch (item) {
      case "myLink":
        return myLink!;
      case "giveRoleToSeveral":
        return {
          label: WORDS.giveRoleToSeveral,
          word: WORDS.giveRoles,
          icon: "people" as const,
          onSelect: mode.enter,
        };
      case "invite":
        return {
          label: WORDS.invite,
          icon: "invite" as const,
          onSelect: invite,
        };
    }
  };
  const lone = head.lone ? headItem(head.lone) : null;

  // A link from outside has no press for the card to hang from, so it hangs
  // from the member's own row, else the search.
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null);
  const toHang = useCardToHang();
  const ready = dir.status !== "loading";
  useEffect(() => {
    if (!toHang || !listEl || !ready) return;
    const spot =
      listEl.querySelector<HTMLElement>(
        `[role="listitem"][data-member="${CSS.escape(toHang)}"]`,
      ) ?? listEl.querySelector<HTMLElement>("input, button");
    if (spot) hangCard(spot);
  }, [toHang, listEl, ready, dir.rows]);

  return (
    <>
      <Pane>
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
              head.button || lone ? (
                <>
                  {head.button === "copyEmails" ? (
                    <CopyEmailsButton emails={dir.emails} />
                  ) : head.button === "invite" ? (
                    <Button
                      label={WORDS.invite}
                      variant="main"
                      size="small"
                      foldsTo="invite"
                      onClick={invite}
                    />
                  ) : null}
                  {head.lone === "myLink" && myLink?.url ? (
                    <CopyButton
                      value={myLink.url}
                      label={WORDS.copyLink}
                      track="Copy my link"
                      failed={WORDS.copyLinkFailed}
                      symbol="link"
                      size="base"
                    />
                  ) : lone ? (
                    <IconButton
                      track="directory-page: word"
                      label={lone.label}
                      word={"word" in lone ? lone.word : undefined}
                      symbol={lone.icon}
                      onClick={lone.onSelect}
                    />
                  ) : null}
                </>
              ) : undefined
            }
            more={
              head.more.length > 0
                ? head.more.map((item): MenuEntry => headItem(item))
                : undefined
            }
          />
        )}
        <PaneBody keep={`directory:${list}`} fresh={asks}>
          <div ref={setListEl} className="fr:contents">
            {list === "invited" ? (
              <InvitedList
                dir={dir}
                onInvite={dir.can.invite ? invite : undefined}
              />
            ) : (
              <ListBody
                dir={dir}
                list={list}
                mode={mode}
                openId={openId}
                onOpen={openMember}
                onSort={setSort}
                office={office}
                onUnfold={unfold}
                onInvite={dir.can.invite ? invite : undefined}
                menuOf={rowMenu.entriesOf}
                messageOf={rowMenu.messageOf}
              />
            )}
          </div>
        </PaneBody>
      </Pane>
      {rowMenu.dialogs}
    </>
  );
}

/**
 * How wide the list is before its rows become columns (picked 12-17): the
 * row's inset, the face, about 170 for the name, the three columns and the
 * row's last place, each with its gap (about 590 besides the name).
 */
const DIRECTORY_COLUMNS_WIDTH = 760;
/** The same for alumni's four columns (#8922), about 740 besides the name. */
const ALUMNI_COLUMNS_WIDTH = 910;

/** A list's columns, and whether it is wide enough for them. */
function columnsFor(
  dir: Directory,
  width: number | null,
  alumni = dir.list === "alumni",
): Pick<MemberColumns, "wide" | "cells"> {
  return {
    wide:
      width !== null &&
      width >= (alumni ? ALUMNI_COLUMNS_WIDTH : DIRECTORY_COLUMNS_WIDTH),
    cells: directoryColumns(dir, alumni),
  };
}

/** Search, sort and filter, then the list the sort draws. */
function ListBody({
  dir,
  list,
  mode,
  openId,
  onOpen,
  onSort,
  office,
  onUnfold,
  onInvite,
  menuOf,
  messageOf,
}: {
  dir: Directory;
  list: Exclude<DirectoryList, "invited">;
  mode: GiveRoleMode;
  openId: string | null;
  onOpen: (userId: string) => void;
  onSort: (sort: string) => void;
  /** The office whose holders are listed under it. */
  office: string | null;
  onUnfold: (roleId: string) => void;
  onInvite?: () => void;
  menuOf: (row: DirectoryRow) => MenuEntry[];
  messageOf: (row: DirectoryRow) => (() => void) | null;
}) {
  // At a phone's width the search keeps the whole line and sort and Filter
  // move under it, as the phone's Directory draws them (#8088): side by
  // side they ran past the pane at 390 and squeezed the search to a circle.
  // Filter folds to its symbol there, as a narrow header's does, so it fits
  // beside "Sorted by ..." in the 230 a 390 window leaves.
  const { ref: toolsRef, width: toolsWidth } =
    useElementWidth<HTMLDivElement>();
  const stacked = toolsWidth !== null && toolsWidth < PANE_TIGHT_WIDTH;
  // Columns once the list is wide enough for them (picked 12-17); two
  // lines, the office at the end, below that.
  const columns: MemberColumns = {
    ...columnsFor(dir, toolsWidth),
    messageOf,
  };
  const sortAndFilter = (
    <>
      {dir.sortOptions.length > 1 && !dir.search.on ? (
        <Picker
          label={WORDS.sortBy}
          size="base"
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
          align={stacked ? "start" : "end"}
        />
      ) : null}
      {dir.filters.length > 0 && !dir.search.on ? (
        <FilterButton size="base" count={dir.filterCount} folded={stacked}>
          <FilterRowsBody filters={dir.filters} />
          <div className="fr:mt-3 fr:flex fr:items-center fr:justify-between fr:border-t fr:border-line fr:pt-3 fr:text-meta fr:text-text-muted">
            <span>{WORDS.shownOf(dir.shown, dir.total)}</span>
            {dir.filterCount > 0 ? (
              <LinkButton
                label={WORDS.clear}
                size="meta"
                onClick={dir.clearFilters}
              />
            ) : null}
          </div>
        </FilterButton>
      ) : null}
    </>
  );
  const hasSortOrFilter =
    !dir.search.on && (dir.sortOptions.length > 1 || dir.filters.length > 0);
  const tools = (
    <div
      ref={toolsRef}
      data-testid="directory-tools"
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <div className="fr:flex fr:items-center fr:gap-2.5">
        <div className="fr:min-w-0 fr:flex-1">
          <SearchField
            size="base"
            value={dir.search.query}
            onChange={dir.search.setQuery}
            placeholder={directorySearchWords(dir)}
          />
        </div>
        {stacked ? null : sortAndFilter}
      </div>
      {stacked && hasSortOrFilter ? (
        <div
          data-testid="directory-sort-filter"
          className="fr:flex fr:min-w-0 fr:items-center fr:gap-2.5"
        >
          {sortAndFilter}
        </div>
      ) : null}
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
    body = <DirectoryBars wide={columns.wide} led={list !== "alumni"} />;
  } else if (dir.search.on) {
    body = (
      <SearchResults
        dir={dir}
        openId={openId}
        onOpen={onOpen}
        onInvite={onInvite}
        menuOf={menuOf}
        columnsOf={(alumni) => ({
          ...columnsFor(dir, toolsWidth, alumni),
          messageOf,
        })}
      />
    );
  } else if (dir.total === 0) {
    body = (
      <EmptyPlace
        place={list === "alumni" ? "alumni" : "directory"}
        onAdd={list === "actives" || list === "all" ? onInvite : undefined}
      />
    );
  } else if (dir.shown === 0) {
    body = <NothingFound query="" line={WORDS.noMatch} />;
  } else if (mode.on) {
    body = (
      <MemberRows rows={dir.rows} openId={null} onOpen={onOpen} mode={mode} />
    );
  } else if (dir.standing?.isError) {
    body = <ErrorCard title={WORDS.cantLoad} onRetry={dir.standing.retry} />;
  } else if (dir.standing?.isLoading) {
    body = <DirectoryBars wide={columns.wide} />;
  } else if (dir.sort === "office") {
    body = (
      <OfficeList
        sections={dir.offices}
        unfolded={office}
        openId={openId}
        onOpen={onOpen}
        onUnfold={onUnfold}
      />
    );
  } else if (dir.sort === DIRECTORY_ORDER_SORT) {
    body = <OrderView dir={dir} openId={openId} onOpen={onOpen} />;
  } else if (dir.classSections.length > 0) {
    body = dir.classSections.map((section) => (
      <section key={section.key} className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={section.title} count={section.rows.length} />
        <MemberRows
          rows={section.rows}
          openId={openId}
          onOpen={onOpen}
          menuOf={menuOf}
          columns={columns}
        />
      </section>
    ));
  } else if (dir.led) {
    const { officers, members, title } = dir.led;
    body = (
      <>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.officers} count={officers.length} />
          <OfficerTiles
            rows={officers}
            openId={openId}
            onOpen={onOpen}
            menuOf={menuOf}
          />
        </section>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={title} count={members.length} />
          <MemberRows
            rows={members}
            openId={openId}
            onOpen={onOpen}
            menuOf={menuOf}
            columns={columns}
          />
        </section>
      </>
    );
  } else {
    const rows = (
      <MemberRows
        rows={dir.rows}
        openId={openId}
        onOpen={onOpen}
        ranked={dir.standing !== null}
        menuOf={menuOf}
        columns={columns}
      />
    );
    // Under who asked to join, the members need their own name.
    body = dir.asked ? (
      <section className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={dir.labels.actives} count={dir.rows.length} />
        {rows}
      </section>
    ) : (
      rows
    );
  }

  return (
    <>
      {tools}
      {dir.asked !== null && dir.status === "ready" && !mode.on ? (
        <AskedToJoin />
      ) : null}
      {body}
      {dir.council && !dir.search.on ? <SchoolSection /> : null}
    </>
  );
}

/**
 * A search that looks through actives and alumni at once (R15Directory), in
 * two short lists with the match lit. Nothing found offers Invite
 * someone to someone who can invite.
 */
function SearchResults({
  dir,
  openId,
  onOpen,
  onInvite,
  menuOf,
  columnsOf,
}: {
  dir: Directory;
  openId: string | null;
  onOpen: (userId: string) => void;
  onInvite?: () => void;
  menuOf: (row: DirectoryRow) => MenuEntry[];
  /** Each of the two lists has its own columns. */
  columnsOf: (alumni: boolean) => MemberColumns;
}) {
  const { search } = dir;
  if (search.isError) {
    return <ErrorCard title={WORDS.cantLoad} onRetry={search.retry} />;
  }
  if (search.loading && search.actives.length + search.alumni.length === 0) {
    return <DirectoryBars wide={columnsOf(dir.list === "alumni").wide} />;
  }
  if (search.actives.length + search.alumni.length === 0) {
    return (
      <NothingFound
        query={search.query}
        line={WORDS.nobodyNamed(search.query.trim())}
        onClear={() => search.setQuery("")}
        also={
          onInvite ? (
            <Button label={WORDS.inviteSomeone} onClick={onInvite} />
          ) : undefined
        }
      />
    );
  }
  return (
    <>
      {search.actives.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.members} count={search.actives.length} />
          <MemberRows
            rows={search.actives}
            openId={openId}
            onOpen={onOpen}
            words={search.words}
            menuOf={menuOf}
            columns={columnsOf(false)}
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
            menuOf={menuOf}
            columns={columnsOf(true)}
          />
        </section>
      ) : null}
    </>
  );
}
