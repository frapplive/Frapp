import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  DIRECTORY_DEFAULT_LIST_SORT,
  DIRECTORY_WORDS as WORDS,
  useDirectory,
  usePledgeClasses,
  type Directory,
  type DirectoryList,
  type DirectoryRow,
} from "@repo/hooks";
import {
  directoryModulesOn,
  directorySearchWords,
  directoryViews,
} from "@repo/hooks/directory-views";
import {
  directoryHeader,
  isCurrentList,
  type DirectoryHeaderItem,
} from "@repo/hooks/directory-page";
import {
  filterValueLabel,
  filtersOn,
  type FilterRow,
} from "@repo/hooks/filter-rows";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  FILTER_CHIP_WORDS,
  ONE_SHOT_ADDRESS_PARAMS,
  addPledgeClassLabel,
} from "@repo/validation";
import { useChapterModules } from "../chat/chapter-modules";
import { SchoolSection } from "../council/school-section";
import { useHoldSwipeBack } from "@/lib/back-target";
import { color, size, space, text } from "@repo/theme/phone";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { Button } from "@repo/ui/phone/button";
import { Chip } from "@repo/ui/phone/chip";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import type { MenuAction, MenuEntry } from "@repo/ui/phone/menu";
import { Header } from "../ui/header";
import { useOpenedAgain } from "../ui/opened-again";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { ViewWord, ViewWordComing } from "@repo/ui/phone/view-word";
import {
  useGiveRoleBar,
  useGiveRoleMode,
  type GiveRoleMode,
} from "./give-role-mode";
import { useCopyEmails } from "../ui/copy-emails";
import { DirectoryBars } from "./directory-bars";
import { InviteSheet } from "./invite-sheet";
import { useMyLinkItem } from "./my-link";
import { InvitedList } from "./invited-list";
import { MemberRows } from "./member-rows";
import { AskedToJoin } from "./asked-to-join";
import { OfficeList } from "./office-list";
import { OfficerStrip } from "./officer-strip";
import { DIRECTORY_SORT_PARAM, ORDER_SORT } from "./order-path";
import { AddClassDialog, ORDER_WORDS, OrderEditor } from "./order-view";
import { useDirectoryRowActions } from "./row-actions";
import { useOpenMember } from "./use-open-member";
import { CopyButton } from "@repo/ui/phone/copy-button";

/**
 * The Directory on the phone (#6454, #9146), web's
 * `frapp/directory/directory-page.tsx` as a pushed screen from the Chapter
 * tab: the chapter's officers as a row of faces, then everyone else, a face,
 * a name and what they do. A council's has who asked to join over them, for
 * someone who can answer (`asked-to-join.tsx`).
 *
 * The word under its name is the list (Actives, Alumni, Invited for someone
 * who can invite) and holds Filter, whose sheet has the sort above the
 * filters; what is on shows as chips to take off. Search and Invite are in
 * the bar, and "..." has the rest by one rule with web's (`directoryHeader`,
 * #7898 row 13). A row opens the person's page (`useOpenMember`), and a long
 * press on it opens Message, Roles and Block (`row-actions.tsx`).
 *
 * Sorted in the chapter's fraternal order, Actives are grouped by class with
 * each row led by its place; an officer who orders it (`members:order`) gets
 * Edit order, which opens the order view (`./order-view`, #6529).
 * `?sort=order:asc` opens it there (Settings' "Order and classes" row).
 * Everything the list reads, and the order it draws, is `useDirectory`
 * (`@repo/hooks`), which web's Directory reads too.
 */
export function DirectoryScreen({
  opensOn,
  inviteOnArrival = false,
}: {
  /**
   * The list it opens on (`directoryPath`): Invited from Members and
   * invites. Someone who can't invite gets Actives, as the hook answers.
   * With none, the list it was left on (#8644).
   */
  opensOn?: DirectoryList;
  /**
   * Opens Invite once, as New's Invite asks (`DIRECTORY_INVITE_PATH`,
   * #8191), for someone who can invite.
   */
  inviteOnArrival?: boolean;
} = {}) {
  const modules = useChapterModules();
  const params = useLocalSearchParams<{
    [DIRECTORY_SORT_PARAM]?: string;
  }>();
  // The order is the Actives'; a link to a list opens it on its own sort.
  const orderAsked = params[DIRECTORY_SORT_PARAM] === ORDER_SORT;
  const listAsked = orderAsked ? "actives" : opensOn;
  const [asked, setAsked] = useKeptView<DirectoryList>(
    "directory:list",
    "actives",
    listAsked,
  );
  const [sort, setSort] = useKeptView<string | null>(
    "directory:sort",
    null,
    orderAsked ? ORDER_SORT : listAsked ? null : undefined,
  );
  const dir = useDirectory({
    list: asked,
    sort,
    ...directoryModulesOn(modules),
    keep: "directory",
    whole: listAsked !== undefined,
  });
  // Invited only for someone who can invite: the hook answers Actives
  // otherwise, with Actives' sorts and filters.
  const { list } = dir;
  const [inviting, setInviting] = useState(false);
  // New's Invite arrives with `new=1` and opens the sheet once: the mark is
  // cleared as it opens, so coming back to the Directory doesn't open it
  // again. It waits for the read that says whether this member can invite.
  const arrived = useRef(false);
  useEffect(() => {
    if (!inviteOnArrival || arrived.current || !dir.can.invite) return;
    arrived.current = true;
    setInviting(true);
    router.setParams({ [ONE_SHOT_ADDRESS_PARAMS.new]: undefined });
  }, [inviteOnArrival, dir.can.invite]);
  const mode = useGiveRoleMode(dir);
  // Edit order holds only while the list can be dragged: a search or a
  // filter, or another sort, closes it.
  const [editing, setEditing] = useState(false);
  const ordering = editing && dir.order.draggable;
  // The phone's own back leaves a mode as the bar's does: the page it would
  // pop holds what they chose.
  const leaveMode = ordering
    ? () => setEditing(false)
    : mode.on
      ? mode.leave
      : undefined;
  useAndroidBack(leaveMode);
  useHoldSwipeBack(leaveMode !== undefined);
  // A chapter with no class yet has no order view to add one in.
  const classesRead = usePledgeClasses({ enabled: dir.can.order });
  const noClasses = dir.can.order && classesRead.data?.length === 0;
  const [addingClass, setAddingClass] = useState(false);
  // Your own row opens your Profile, as web's does (#7546).
  const openMember = useOpenMember(dir.viewerId);
  const setList = (next: DirectoryList) => {
    mode.leave();
    setEditing(false);
    setAsked(next);
    setSort(null);
  };
  // The notice that someone asked to join, tapped with this list in front:
  // they are over it, which a search or a place further down would hide.
  const scrollRef = useRef<ScrollView | null>(null);
  useOpenedAgain(() => {
    if (!listAsked) return;
    setList(listAsked);
    dir.search.setQuery("");
    dir.clearFilters();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  });

  // The lists are the word under the name; a council that can't invite has
  // the one list, so no word. Its place holds while they aren't known.
  const views = directoryViews(dir);
  const viewsComing =
    dir.status === "loading" && !(dir.council && !dir.can.invite);

  const myLink = useMyLinkItem(dir.can.invite);
  const rowActions = useDirectoryRowActions(dir);
  const header = directoryHeader({
    list,
    canInvite: dir.can.invite,
    canGiveRole: dir.can.giveRole,
    canCopyEmails: dir.can.copyEmails,
    hasMyLink: myLink !== null,
  });
  const headerEntries: Record<DirectoryHeaderItem, MenuAction | null> = {
    myLink,
    invite: {
      label: WORDS.invite,
      icon: "invite",
      onSelect: () => setInviting(true),
    },
    giveRoleToSeveral: {
      label: WORDS.giveRoleToSeveral,
      icon: "people",
      onSelect: mode.enter,
    },
  };
  const addsClass = noClasses && isCurrentList(list);
  // Alone, a member's link is a copy button, which answers itself (#8554).
  const alone = header.lone === "myLink" && !addsClass;
  // The phone's own extra: a chapter with no class yet adds one from here.
  const items: MenuAction[] = [
    ...(alone ? [] : header.lone ? [header.lone] : header.more).flatMap(
      (item) => {
        const entry = headerEntries[item];
        return entry ? [entry] : [];
      },
    ),
    ...(addsClass
      ? [
          {
            label: addPledgeClassLabel(dir.classWord),
            track: "directory-screen: add pledge class label",
            icon: "plus" as const,
            onSelect: () => setAddingClass(true),
          },
        ]
      : []),
  ];
  const copyEmails = useCopyEmails(dir.emails);
  const giving = useGiveRoleBar(mode, dir);
  const resting = !mode.on && !ordering;
  const pickSort = (next: string) =>
    setSort(next === DIRECTORY_DEFAULT_LIST_SORT ? null : next);
  // Sort leads, over the filters, as on web (#8315).
  const rows: FilterRow[] = [
    ...(dir.sortOptions.length > 1
      ? [
          {
            key: "sort",
            label: WORDS.sortBy,
            options: dir.sortOptions,
            value: dir.sort,
            anyValue: dir.sort,
            onChange: pickSort,
            isSort: true,
          },
        ]
      : []),
    ...dir.filters,
  ];
  const filter =
    list !== "invited" && rows.length > 0
      ? { rows, fact: WORDS.shownOf(dir.shown, dir.total) }
      : undefined;

  return (
    <Screen
      refreshable
      keep={`directory:${list}`}
      fresh={listAsked !== undefined}
      scrollRef={scrollRef}
      header={
        <Header
          title={
            ordering
              ? ORDER_WORDS.editOrder
              : mode.on
                ? WORDS.giveRoleToSeveral
                : WORDS.title
          }
          aside={
            resting && alone && myLink ? (
              <CopyButton
                value={myLink.url}
                label={WORDS.copyLink}
                track="Copy my link"
                failed={WORDS.copyLinkFailed}
                symbol={myLink.icon}
                size="large"
              />
            ) : undefined
          }
          more={resting && items.length > 0 ? items : undefined}
          view={
            // A search looks through every list at once. Giving a role is
            // on the list it began on, still narrowed by its filters.
            ordering || dir.search.on ? undefined : viewsComing ? (
              <ViewWordComing />
            ) : (
              <ViewWord
                label={WORDS.lists}
                views={mode.on ? undefined : views}
                value={list}
                onChange={setList}
                filter={filter}
              />
            )
          }
        />
      }
      bar={
        ordering
          ? {
              onBack: leaveMode,
              main: {
                label: ORDER_WORDS.done,
                symbol: "check",
                onPress: () => setEditing(false),
              },
            }
          : mode.on
            ? giving.bar
            : {
                main:
                  header.button === "invite"
                    ? {
                        label: WORDS.invite,
                        symbol: "invite",
                        onPress: () => setInviting(true),
                      }
                    : header.button === "copyEmails"
                      ? copyEmails
                      : null,
                search:
                  list === "invited" || dir.status !== "ready"
                    ? null
                    : {
                        value: dir.search.query,
                        onChange: dir.search.setQuery,
                        placeholder: directorySearchWords(dir),
                      },
              }
      }
    >
      <View style={styles.body}>
        {list === "invited" ? (
          <InvitedList
            dir={dir}
            onInvite={dir.can.invite ? () => setInviting(true) : undefined}
          />
        ) : (
          <ListBody
            dir={dir}
            list={list}
            mode={mode}
            ordering={ordering}
            onEditOrder={() => setEditing(true)}
            onOpen={openMember}
            onSort={pickSort}
            onInvite={dir.can.invite ? () => setInviting(true) : undefined}
            menuFor={rowActions.menuFor}
          />
        )}
        {dir.council && list !== "invited" && resting && !dir.search.on ? (
          <SchoolSection />
        ) : null}
      </View>
      {rowActions.node}
      {giving.node}
      {dir.can.invite ? (
        <InviteSheet
          open={inviting}
          onClose={() => setInviting(false)}
          chapterName={dir.chapterName}
        />
      ) : null}
      {noClasses ? (
        <AddClassDialog
          open={addingClass}
          classWord={dir.classWord}
          onClose={() => setAddingClass(false)}
          onAdded={() => {
            setSort(ORDER_SORT);
            setEditing(true);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** What is on, as chips, then the list the sort draws. */
function ListBody({
  dir,
  list,
  mode,
  ordering,
  onEditOrder,
  onOpen,
  onSort,
  onInvite,
  menuFor,
}: {
  dir: Directory;
  list: Exclude<DirectoryList, "invited">;
  mode: GiveRoleMode;
  /** Edit order is open: the order view, with no search, sort or filter. */
  ordering: boolean;
  onEditOrder: () => void;
  onOpen: (userId: string) => void;
  onSort: (sort: string) => void;
  onInvite?: () => void;
  menuFor?: (row: DirectoryRow) => MenuEntry[];
}) {
  const on = filtersOn(dir.filters);
  // Sort lives in the Filter sheet (#8315), so a sort other than A to Z
  // leaves a chip beside the filters' chips: the list says why its order
  // changed, and the X puts it back.
  const sorted =
    dir.sort !== DIRECTORY_DEFAULT_LIST_SORT
      ? dir.sortOptions.find((option) => option.value === dir.sort)
      : undefined;
  const chips =
    !ordering && !dir.search.on && (on.length > 0 || sorted) ? (
      <View style={styles.chips}>
        {sorted ? (
          <Chip
            label={sorted.says}
            onRemove={() => onSort(DIRECTORY_DEFAULT_LIST_SORT)}
            removeLabel={WORDS.clearSort(sorted.label)}
          />
        ) : null}
        {on.map((filter) => (
          <Chip
            key={filter.key}
            label={filter.chip ?? filterValueLabel(filter)}
            onRemove={() => filter.onChange(filter.anyValue)}
            removeLabel={FILTER_CHIP_WORDS.remove(
              filter.label,
              filterValueLabel(filter),
            )}
          />
        ))}
        <Text style={styles.count}>{WORDS.shownOf(dir.shown, dir.total)}</Text>
      </View>
    ) : null;

  let body: ReactNode;
  if (dir.status === "error") {
    body = (
      <ErrorCard title={WORDS.cantLoad} error={dir.error} onRetry={dir.retry} />
    );
  } else if (dir.status === "loading") {
    body = <DirectoryBars led={list !== "alumni"} />;
  } else if (dir.search.on) {
    body = (
      <SearchResults
        dir={dir}
        onOpen={onOpen}
        onInvite={onInvite}
        menuFor={menuFor}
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
    body = <MemberRows rows={dir.rows} onOpen={onOpen} mode={mode} />;
  } else if (dir.standing?.isError) {
    body = <ErrorCard title={WORDS.cantLoad} onRetry={dir.standing.retry} />;
  } else if (dir.standing?.isLoading) {
    body = <DirectoryBars />;
  } else if (ordering) {
    body = <OrderEditor dir={dir} />;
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
    body = dir.classSections.map((section, at) => (
      <View key={section.key}>
        <SectionHeader
          title={section.title}
          count={section.rows.length}
          // The classes are what it orders, so it is on the first of them.
          action={
            at === 0 && dir.order.draggable ? (
              <LinkButton label={ORDER_WORDS.editOrder} onPress={onEditOrder} />
            ) : undefined
          }
        />
        <MemberRows
          rows={section.rows}
          onOpen={onOpen}
          ranked={isCurrentList(list)}
          menuFor={menuFor}
          laid={list === "alumni"}
        />
      </View>
    ));
  } else if (dir.led) {
    const { officers, members, title } = dir.led;
    body = (
      <>
        <View>
          <SectionHeader title={WORDS.officers} count={officers.length} />
          <OfficerStrip rows={officers} onOpen={onOpen} menuFor={menuFor} />
        </View>
        {members.length > 0 ? (
          <View>
            <SectionHeader title={title} count={members.length} />
            <MemberRows rows={members} onOpen={onOpen} menuFor={menuFor} laid />
          </View>
        ) : null}
      </>
    );
  } else {
    const rows = (
      <MemberRows
        rows={dir.rows}
        onOpen={onOpen}
        ranked={dir.standing !== null}
        menuFor={menuFor}
        laid
      />
    );
    // Under who asked to join, the members need their own name.
    body = dir.asked ? (
      <View>
        <SectionHeader title={dir.labels.actives} count={dir.rows.length} />
        {rows}
      </View>
    ) : (
      rows
    );
  }

  return (
    <>
      {chips}
      {dir.asked !== null && dir.status === "ready" && !mode.on ? (
        <AskedToJoin />
      ) : null}
      {body}
    </>
  );
}

/**
 * A search that looks through actives and alumni at once (R15Directory's
 * "Search on the phone"), in two short lists with the match lit. Nothing
 * found offers the way back, and Invite someone to someone who can invite.
 */
function SearchResults({
  dir,
  onOpen,
  onInvite,
  menuFor,
}: {
  dir: Directory;
  onOpen: (userId: string) => void;
  onInvite?: () => void;
  menuFor?: (row: DirectoryRow) => MenuEntry[];
}) {
  const { search } = dir;
  if (search.isError) {
    return <ErrorCard title={WORDS.cantLoad} onRetry={search.retry} />;
  }
  if (search.loading && search.actives.length + search.alumni.length === 0) {
    return <DirectoryBars />;
  }
  if (search.actives.length + search.alumni.length === 0) {
    return (
      <NothingFound
        query={search.query}
        line={WORDS.nobodyNamed(search.query.trim())}
        onClear={() => search.setQuery("")}
        also={
          onInvite ? (
            <Button label={WORDS.inviteSomeone} onPress={onInvite} />
          ) : undefined
        }
      />
    );
  }
  return (
    <>
      {search.actives.length > 0 ? (
        <View>
          <SectionHeader title={WORDS.members} count={search.actives.length} />
          <MemberRows
            rows={search.actives}
            onOpen={onOpen}
            words={search.words}
            menuFor={menuFor}
            laid
          />
        </View>
      ) : null}
      {search.alumni.length > 0 ? (
        <View>
          <SectionHeader title={WORDS.alumni} count={search.alumni.length} />
          <MemberRows
            rows={search.alumni}
            onOpen={onOpen}
            words={search.words}
            menuFor={menuFor}
            laid
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  chips: {
    paddingHorizontal: size.screenInset,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  count: { ...text("meta"), color: color.textMuted },
  value: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  range: {
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[3],
  },
  rangeLabel: { ...text("label"), color: color.text },
  rangeEnds: { flexDirection: "row", gap: space[2.5] },
  sheetFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: size.screenInset,
    paddingTop: space[3],
  },
});
