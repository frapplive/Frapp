import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  DIRECTORY_DEFAULT_LIST_SORT,
  DIRECTORY_WORDS as WORDS,
  useDirectory,
  useMemberDisplayNames,
  usePledgeClasses,
  type Directory,
  type DirectoryList,
  type DirectoryRow,
} from "@repo/hooks";
import {
  directoryModulesOn,
  directoryRowFacts,
  directoryRowMarks,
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
import { MEMBER_PARAM } from "../shell/places";
import { useOpenMember } from "./member-sheet";
import { useHoldSwipeBack } from "@/lib/back-target";
import { firstParam } from "@/lib/route-params";
import { color, size, space, text } from "@repo/theme/phone";
import { useAndroidBack } from "../ui/android-back";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Chip } from "../ui/chip";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Face } from "../ui/face";
import { Field } from "../ui/field";
import { Header } from "../ui/header";
import { type MenuEntry } from "../ui/menu";
import { PickerList, PickerPill } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { ErrorCard } from "../ui/states";
import { HoverWord } from "../ui/hover-word";
import { StatusSymbol } from "../ui/status-symbol";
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
import { OfficeList } from "./office-list";
import { DIRECTORY_SORT_PARAM, ORDER_SORT } from "./order-path";
import { AddClassDialog, ORDER_WORDS, OrderEditor } from "./order-view";
import { useDirectoryRowActions } from "./row-actions";

/**
 * The Directory on the phone (#6454, 3D2 to 3D4; boards R8Phones and
 * R15Directory's phones), web's `frapp/directory/directory-page.tsx` as a
 * pushed screen from the chapter's page. Reached from the chapter's name
 * (Paul, 2026-11-30, 11:50 AM).
 *
 * One list of the chapter. The header holds the way back and, by one rule
 * with web's (`directoryHeader`, #7898 row 13), Invite as its button on
 * Actives for someone who can invite, and "..." for the rest (My link, Give
 * a role to several, Invite off Actives), a "..." of one being that one's
 * icon button. Under the title the lists: Actives, Alumni, and Invited for
 * someone who can invite. Under them, as the boards draw it, the
 * always-on search, then the one sort picker that also groups (name,
 * office, pledge class, most points, most service hours; class year for
 * alumni) and the one Filter button, whose sheet lists Sorted by above the
 * filters, each opening its choices in the sheet's place (R15's "The filter
 * on the phone"). Filters that are on show as chips you can take off, with
 * how many are left.
 *
 * A row opens the member's card over the list (`useOpenMember`; yours
 * opens your Profile tab), the one way to read a member (Paul, 2026-12-17:
 * one card, no full profile), and `?member=` opens it there from a link,
 * the bell or Search (`memberPath`). A long press on it opens Message, Roles and Block
 * (`row-actions.tsx`, #7898 row 7).
 *
 * Sorted in the chapter's fraternal order, Actives are grouped by class with
 * each row led by its place; an officer who orders it (`members:order`) gets
 * Edit order, which opens the order view (`./order-view`, #6529).
 * `?sort=order:asc` opens it there (Settings' "Order and classes" row). Everything the list reads, and the order it draws,
 * is `useDirectory` (`@repo/hooks`), which web's Directory reads too.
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
    [MEMBER_PARAM]?: string | string[];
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
  // A link, the bell or Search names a member: their card opens once the
  // list knows who you are, so your own opens your Profile instead.
  const linked = firstParam(params[MEMBER_PARAM]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!linked || !dir.viewerId || opened.current === linked) return;
    opened.current = linked;
    openMember(linked);
  }, [linked, dir.viewerId, openMember]);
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
          picture={ordering || mode.on ? undefined : "lanyard"}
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
    body = <DirectoryBars />;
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

/**
 * A group of member rows (R8Phones), web's `MemberRows`: a face, the name
 * and one line. A member still setting up wears the yellow waiting symbol,
 * its word on a press. Under a ranking the place leads, drawn once for a
 * shared place, and the total ends the row; the viewer's own row is marked.
 * In the give-a-role mode each row has its box, and the answer for that
 * member once a role was given; out of it a long press opens the row's
 * menu (`menuFor`).
 *
 * A line waits for the roles and the tiers (note 275); until then the row
 * draws the name alone, at the row's own height, rather than an office that
 * would change.
 *
 * `laid` is a plain list's two lines (12-17, web's narrow rows): the office
 * at the end of the name's line, the class and the year they graduate
 * under it, and an officer's yellow mark on a member missing a base role.
 */
export function MemberRows({
  rows,
  onOpen,
  ranked = false,
  words = [],
  mode,
  menuFor,
  laid = false,
}: {
  rows: readonly DirectoryRow[];
  onOpen: (userId: string) => void;
  ranked?: boolean;
  words?: readonly string[];
  mode?: GiveRoleMode;
  /** A row's long-press menu (`useDirectoryRowActions`). */
  menuFor?: (row: DirectoryRow) => MenuEntry[];
  /** A plain list: the office at the row's end, the class and year under the name. */
  laid?: boolean;
}) {
  const faces = useMemberDisplayNames();
  const { width } = useWindowDimensions();
  const twoLines = laid && !ranked && !mode;
  return (
    <Group>
      {rows.map((row, index) => {
        const { userId, draws, spoken, tie, result } = directoryRowMarks(
          row,
          rows[index - 1]?.rank ?? null,
          ranked,
          mode,
        );
        const face = (
          <Face
            name={row.name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
          />
        );
        const meta = result
          ? result.line
          : !row.lineReady
            ? undefined
            : twoLines
              ? (directoryRowFacts(row) ?? undefined)
              : (row.line ?? undefined);
        const office = twoLines && row.lineReady ? row.columns.office : null;
        const mark = row.missingBase ? (
          <StatusSymbol status="waiting" word={WORDS.needsBaseRole} />
        ) : row.pending ? (
          <StatusSymbol status="waiting" word={WORDS.pending} />
        ) : null;
        return (
          <Row
            key={userId}
            current={ranked && row.own}
            lead={
              mode ? (
                // R8Bulk keeps the face beside the box, so a member is
                // found by their face while choosing.
                <View style={styles.ranked}>
                  {mode.checkbox(row)}
                  {face}
                </View>
              ) : ranked ? (
                <View style={styles.ranked}>
                  <Text style={styles.rank} importantForAccessibility="no">
                    {draws ? String(row.rank) : ""}
                  </Text>
                  {face}
                </View>
              ) : (
                face
              )
            }
            title={row.name}
            lit={words}
            meta={meta}
            label={
              [row.name, office, spoken, meta].filter(Boolean).join(", ") ||
              undefined
            }
            trailing={
              twoLines && (office || mark || row.emailLocked) ? (
                <View style={styles.end}>
                  {office ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.office,
                        {
                          maxWidth: Math.min(
                            size.classColumn,
                            width * OFFICE_SHARE,
                          ),
                        },
                      ]}
                      importantForAccessibility="no"
                    >
                      {office}
                    </Text>
                  ) : null}
                  {row.emailLocked ? (
                    <HoverWord word={WORDS.hiddenByApple}>
                      <Symbol name="lock" size="small" tint={color.textFaint} />
                    </HoverWord>
                  ) : null}
                  {mark}
                </View>
              ) : mark ? (
                mark
              ) : ranked && row.figure ? (
                <Text style={styles.figure}>
                  {tie ? `${tie} · ` : ""}
                  {row.figure}
                </Text>
              ) : undefined
            }
            onOpen={mode ? () => mode.toggle(row) : () => onOpen(userId)}
            menu={mode ? undefined : menuFor?.(row)}
          />
        );
      })}
    </Group>
  );
}

type MenuAction = Exclude<MenuEntry, "separator">;

/**
 * The most of the screen's width the office at a row's end takes, up to a
 * class column's: on a narrow phone it is cut before the name, which is what
 * a member is found by (#8732).
 */
const OFFICE_SHARE = 0.33;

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
  ranked: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rank: {
    ...text("meta"),
    minWidth: size.faceSmall,
    textAlign: "right",
    color: color.textMuted,
  },
  figure: { ...text("meta"), color: color.textMuted },
  end: { flexDirection: "row", alignItems: "center", gap: space[2] },
  office: { ...text("meta"), color: color.textMuted },
});
