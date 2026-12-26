import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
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
  CONTROL_WORDS,
  FILTER_CHIP_WORDS,
  ONE_SHOT_ADDRESS_PARAMS,
  addPledgeClassLabel,
} from "@repo/validation";
import { useChapterModules } from "../chat/chapter-modules";
import { SchoolSection } from "../council/school-section";
import { useHoldSwipeBack } from "@/lib/back-target";
import { color, size, space, text } from "@repo/theme/phone";
import { useAndroidBack } from "../ui/android-back";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Chip } from "../ui/chip";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Field } from "../ui/field";
import { Header } from "../ui/header";
import type { MenuAction, MenuEntry } from "../ui/menu";
import { PickerList, PickerPill } from "../ui/picker";
import { Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { ViewWord, ViewWordComing } from "../ui/view-word";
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
import { OfficeList } from "./office-list";
import { OfficerStrip } from "./officer-strip";
import { DIRECTORY_SORT_PARAM, ORDER_SORT } from "./order-path";
import { AddClassDialog, ORDER_WORDS, OrderEditor } from "./order-view";
import { useDirectoryRowActions } from "./row-actions";
import { useOpenMember } from "./use-open-member";

/**
 * The Directory on the phone (#6454, #9146), web's
 * `frapp/directory/directory-page.tsx` as a pushed screen from the Chapter
 * tab: the chapter's officers as a row of faces, then everyone else, a face,
 * a name and what they do.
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
  const [filtering, setFiltering] = useState(false);
  // Sort is the sheet's first row (#8315).
  const hasSheet =
    list !== "invited" &&
    (dir.sortOptions.length > 1 || dir.filters.length > 0);

  return (
    <Screen
      refreshable
      keep={`directory:${list}`}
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
                filter={
                  hasSheet
                    ? {
                        count: dir.filterCount,
                        onOpen: () => setFiltering(true),
                      }
                    : undefined
                }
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
      {hasSheet ? (
        <DirectoryFilterSheet
          dir={dir}
          onSort={pickSort}
          open={filtering}
          onClose={() => setFiltering(false)}
        />
      ) : null}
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
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.cantLoad}
          error={dir.error}
          onRetry={dir.retry}
        />
      </View>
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
    body = (
      <View style={styles.inset}>
        <ErrorCard title={WORDS.cantLoad} onRetry={dir.standing.retry} />
      </View>
    );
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
    body = (
      <MemberRows
        rows={dir.rows}
        onOpen={onOpen}
        ranked={dir.standing !== null}
        menuFor={menuFor}
        laid
      />
    );
  }

  return (
    <>
      {chips}
      {body}
    </>
  );
}

/**
 * The Directory's filters (R15Directory's "The filter on the phone"): Sorted
 * by above the filters, the same rows in the same order as web's panel, each
 * with what it is set to; pressed, a row's choices take the sheet's place and
 * a pick comes back. Each takes effect as it is set, so there is no Apply;
 * the foot says how many the list now holds, with Clear once a filter is on.
 */
function DirectoryFilterSheet({
  dir,
  onSort,
  open,
  onClose,
}: {
  dir: Directory;
  onSort: (sort: string) => void;
  open: boolean;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  // A range's From and To are each picked from their own list.
  const picked = dir.filters
    .flatMap((row) => [
      { row, title: row.label },
      ...(row.ends ?? []).map((end) => ({
        row: end,
        title: `${row.label}, ${end.label.toLowerCase()}`,
      })),
    ])
    .find(({ row }) => row.key === picking);
  const filter = picked?.row ?? null;
  const sortSays =
    dir.sortOptions.find((option) => option.value === dir.sort)?.label ?? "";
  const close = () => {
    onClose();
    setPicking(null);
  };
  return (
    <Sheet
      track="directory-screen: sort by"
      // A picker's list scrolls by itself; the rows here can outgrow a small phone.
      scrolls={picking === null}
      edge="flush"
      open={open}
      onClose={close}
      title={
        picking === "sort"
          ? WORDS.sortBy
          : (picked?.title ?? CONTROL_WORDS.filter)
      }
    >
      {picking === "sort" ? (
        <PickerList
          value={dir.sort}
          options={dir.sortOptions.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          onPick={(next) => {
            setPicking(null);
            if (next !== dir.sort) onSort(next);
          }}
        />
      ) : filter ? (
        <PickerList
          value={filter.value}
          options={filter.options.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          onPick={(next) => {
            setPicking(null);
            filter.onChange(next);
          }}
        />
      ) : (
        <View>
          {dir.sortOptions.length > 1 ? (
            <Row
              size="base"
              title={WORDS.sortBy}
              trailing={<Value words={sortSays} />}
              onOpen={() => setPicking("sort")}
            />
          ) : null}
          {dir.filters.map((row) =>
            row.ends ? (
              <RangeRow key={row.key} row={row} onPick={setPicking} />
            ) : (
              <Row
                key={row.key}
                size="base"
                title={row.label}
                trailing={<Value words={filterValueLabel(row)} />}
                onOpen={() => setPicking(row.key)}
              />
            ),
          )}
          <View style={styles.sheetFoot}>
            <Text style={styles.count}>
              {WORDS.shownOf(dir.shown, dir.total)}
            </Text>
            {dir.filterCount > 0 ? (
              <LinkButton
                size="meta"
                label={WORDS.clear}
                onPress={dir.clearFilters}
              />
            ) : null}
          </View>
        </View>
      )}
    </Sheet>
  );
}

/** A range's From and To, side by side under its name; each opens its list. */
function RangeRow({
  row,
  onPick,
}: {
  row: FilterRow;
  onPick: (key: string) => void;
}) {
  return (
    <View style={styles.range}>
      <Text style={styles.rangeLabel}>{row.label}</Text>
      <View style={styles.rangeEnds}>
        {row.ends?.map((end) => (
          <Field key={end.key} label={end.label}>
            <PickerPill
              shown={filterValueLabel(end)}
              label={`${row.label}, ${end.label}`}
              onPress={() => onPick(end.key)}
            />
          </Field>
        ))}
      </View>
    </View>
  );
}

/** What a filter row is set to, then the arrow that opens its choices. */
function Value({ words }: { words: string }) {
  return (
    <>
      <Text style={styles.value} numberOfLines={1}>
        {words}
      </Text>
      <Symbol name="open" size="small" tint={color.textFaint} />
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
    return (
      <View style={styles.inset}>
        <ErrorCard title={WORDS.cantLoad} onRetry={search.retry} />
      </View>
    );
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
  inset: { paddingHorizontal: size.screenInset },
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
