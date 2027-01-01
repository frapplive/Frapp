import {
  Children,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  type SheetCloseHow,
  SheetRecord,
  useSheetCloseHow,
} from "@repo/hooks/sheet-record";
import { CONTROL_WORDS } from "@repo/validation";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { BAR_TALL } from "../bar-foot/bar-foot.phone";
import { BarGrown, BarPull } from "../bar/bar-grown.phone";
import { useBarTab } from "../bar-host/bar-host.phone";
import type { BarMain } from "../bar-main/bar-main.phone";
import {
  type BarSearch,
  Round,
  Search,
  type SearchUse,
} from "../bar-middle/bar-middle.phone";
import { BAR_EDGE } from "../stands-on/stands-on.phone";
import { BarRow } from "../bar/bar-row.phone";
import { Button } from "../button/button.phone";
import { EdgeTaken } from "../edge/edge.phone";
import { SearchField } from "../field/field.phone";
import { useUnsavedGuard } from "../unsaved-guard/unsaved-guard.phone";

/**
 * A sheet's commit: the form's one main action, where the bar's button was,
 * and red where it destroys (Remove).
 */
export type SheetCommit = BarMain & { danger?: boolean };

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /**
   * What is picked ("Sort by", "Status") or what the form makes ("Log
   * hours"). It takes a second line when it needs one, since it often carries
   * a name. A sheet headed by its own thing (a council's mark over its
   * question) passes `head` and `label` instead.
   */
  title?: string;
  /** What stands at the title's end: the emoji picker's skin tone. */
  titleEnd?: ReactNode;
  /** The sheet's own head, where a title doesn't say it. */
  head?: ReactNode;
  /** One quiet line under the title: whose, or for what ("Due Friday"). */
  meta?: string;
  /** What the sheet is, for a screen reader, when it has no title: "New". */
  label?: string;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title or label is built at runtime (a member's name). Fixed wording
   * needs none: the title, else the label, is the name.
   */
  track?: string;
  /** How tall it stands (`BarGrown`). What is in it scrolls either way. */
  height?: "fit" | "tall";
  /**
   * The sheet scrolls what is in it, so a long list reaches its last row
   * whoever opens it (a chapter's 30 roles ran under the bottom edge in
   * four sheets that forgot their own scroll view, 2026-12-14). Pass false
   * only when what is in it scrolls by itself: a `SheetList`, a FlatList, a
   * SectionList, or a scroll view with props of its own.
   */
  scrolls?: boolean;
  /**
   * Where what is in it starts. `inset` (the default): under the title, so
   * a field, a line of words, a group and a section heading all line up, and
   * a group, a heading or an error card adds no inset of its own (#8192).
   * `flush`: for rows that carry the inset inside themselves (a picker's, a
   * grid of photos), so what is pressed reaches the sheet's sides.
   */
  edge?: "inset" | "flush";
  /**
   * Set on a sheet that holds a form: whether it holds work that closing
   * would throw away. Cancel, a tap outside, a drag down or Android's back
   * then ask "Discard your changes?" before losing it (2026-12-14: a close
   * button shut four forms unsaved). Leave it out on a sheet where picking
   * is the commit.
   */
  changed?: boolean;
  /**
   * Set while what the form holds is being sent and it can't be left: Cancel
   * is greyed, and every other way out does nothing until that finishes, as
   * web's `Dialog`'s.
   */
  busy?: boolean;
  /**
   * Set while the sheet shows a step inside it (Permissions, over the
   * folders of Add to Documents, #8555): Back, in Cancel's place, to what it
   * was opened for. Android's back takes it too; every other way out still
   * closes the sheet.
   */
  onStepBack?: () => void;
  /** The form's commit, in the bar's button's place. */
  commit?: SheetCommit;
  /**
   * What stands first in the row, in Cancel's place: a way out that is an
   * answer ("Not now"), or a filter's Clear.
   */
  aside?: Pick<BarMain, "label" | "onPress" | "track" | "pending">;
  /** Quiet buttons over the commit: what else can be done with the form. */
  options?: ReactNode;
  /** A fact beside the X: how many a filter leaves. */
  fact?: string;
  children: ReactNode;
};

/**
 * What someone picks from or fills in: the bar grown open (`BarGrown`, #9165).
 * It draws the three parts every sheet shares, so no sheet lays them out by
 * hand (#8192):
 *
 * - the title (or `head`), which a drag anywhere on pulls down;
 * - the body, at the sheet's one edge, scrolling;
 * - the bar's own row, where the bar was: the way out first, then a search,
 *   and a form's commit last, under the thumb that opened it.
 *
 * It closes by that way out (a form's Cancel, a pick's X), a tap outside, a
 * drag down on its title, Android's back button, or a screen reader's escape
 * gesture. A form passes `changed`, so a close that would lose what was typed
 * asks first (Paul, 2026-12-17).
 */
export function Sheet({ open, ...sheet }: SheetProps) {
  return open ? <OpenSheet {...sheet} /> : null;
}

function OpenSheet({
  onClose,
  title,
  titleEnd,
  head,
  meta,
  label,
  track,
  height = "fit",
  scrolls = true,
  edge = "inset",
  changed,
  busy = false,
  onStepBack,
  commit,
  aside,
  options,
  fact,
  children,
}: Omit<SheetProps, "open">) {
  const guard = useUnsavedGuard({ changed: changed === true });
  const isForm = changed !== undefined || commit !== undefined;
  const from = useBarTab() === null ? size.barRow : BAR_TALL;
  // How the member closed it, for the record of its closing (#8313). A
  // close its owner makes (a commit, a pick) stays "app".
  const { closeHowRef, markClose } = useSheetCloseHow();
  const closeBy = (way: SheetCloseHow) => {
    if (busy) return;
    guard.attempt(() => {
      markClose(way);
      onClose();
    });
  };
  const [search, setSearch] = useState<BarSearch | null>(null);
  const [use, setUse] = useState<SearchUse>(null);
  // It keeps its height while it is searched, so nothing moves under the
  // finger as the rows get fewer.
  const holds = Boolean(search?.value);
  const fills = (height !== "fit" || holds) && styles.filling;
  const headed = title !== undefined || head !== undefined;
  const inset = edge === "inset" ? styles.inset : styles.flush;
  const body = (
    <EdgeTaken.Provider value={edge === "inset"}>
      <SheetSearchContext value={commit ? null : setSearch}>
        {children}
      </SheetSearchContext>
    </EdgeTaken.Provider>
  );
  return (
    <>
      <SheetRecord
        name={track ?? title ?? label ?? "Sheet"}
        closeHowRef={closeHowRef}
      />
      <BarGrown
        testID="sheet"
        label={title ?? label}
        from={from}
        height={height}
        holds={holds}
        onBack={onStepBack ?? (() => closeBy("back"))}
        onGone={onClose}
        onOutside={() => closeBy("outside")}
        onDragged={() => closeBy("drag")}
        asks={changed === true || busy}
      >
        {headed ? (
          <BarPull testID="sheet-head">
            <View style={styles.head}>
              {title ? (
                <View style={styles.titled}>
                  <View style={styles.titles}>
                    <Text
                      style={styles.title}
                      accessibilityRole="header"
                      numberOfLines={2}
                    >
                      {title}
                    </Text>
                    {meta ? (
                      <Text style={styles.meta} numberOfLines={2}>
                        {meta}
                      </Text>
                    ) : null}
                  </View>
                  {titleEnd ? (
                    <View style={styles.titleEnd}>{titleEnd}</View>
                  ) : null}
                </View>
              ) : (
                head
              )}
            </View>
          </BarPull>
        ) : null}
        {scrolls ? (
          <ScrollView
            testID="sheet-body"
            style={[styles.body, fills]}
            contentContainerStyle={[
              inset,
              styles.foot,
              !headed && styles.untitled,
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            indicatorStyle={scrollbar.indicatorOnPhone}
          >
            {body}
          </ScrollView>
        ) : (
          <View
            testID="sheet-body"
            style={[styles.fixedBody, fills, inset, !headed && styles.untitled]}
          >
            {body}
          </View>
        )}
        {options ? <View style={styles.options}>{options}</View> : null}
        <BarRow testID="sheet-foot">
          {onStepBack ? (
            <Round
              symbol="back"
              label={CONTROL_WORDS.back}
              track="Sheet step back"
              onPress={onStepBack}
            />
          ) : aside ? (
            <Button
              label={aside.label}
              track={aside.track}
              pending={aside.pending}
              onPress={aside.onPress}
            />
          ) : isForm ? (
            <Button
              variant="plain"
              label={CONTROL_WORDS.cancel}
              track="Cancel sheet"
              pending={busy}
              onPress={() => closeBy("cancel")}
            />
          ) : null}
          <View style={styles.middle}>
            {search ? (
              <Search search={search} away={false} onUse={setUse} />
            ) : fact ? (
              <Text style={styles.fact} numberOfLines={1}>
                {fact}
              </Text>
            ) : null}
          </View>
          {commit ? (
            <Button
              variant={commit.danger ? "danger" : "main"}
              label={commit.label}
              track={commit.track}
              onPress={commit.onPress}
              symbol={commit.symbol}
              unmet={commit.unmet}
              pending={commit.pending}
            />
          ) : isForm || use !== null ? null : (
            // While a search is used its own X is here.
            <Round
              symbol="close"
              label={CONTROL_WORDS.close}
              track="Close sheet"
              onPress={() => closeBy("x")}
            />
          )}
        </BarRow>
      </BarGrown>
      {guard.dialog}
    </>
  );
}

const SheetSearchContext = createContext<
  ((search: BarSearch | null) => void) | null
>(null);

/**
 * The search of what a sheet lists, typed in the bar's row at its foot, so
 * the keyboard and the list are both in reach. Drawn outside a sheet (a pill's
 * bubble, a page), or in one whose commit has that row, it is a search field
 * where it stands.
 */
export function SheetSearch(search: BarSearch) {
  const tell = useContext(SheetSearchContext);
  const { value, placeholder, autoFocus, onChange } = search;
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });
  useEffect(() => {
    tell?.({
      value,
      placeholder,
      autoFocus,
      onChange: (next) => change.current(next),
    });
  }, [tell, value, placeholder, autoFocus]);
  useEffect(() => () => tell?.(null), [tell]);
  return tell ? null : <SearchField {...search} />;
}

/** How many rows are left in view above the one a list opens at. */
const ROWS_ABOVE = 3;

/**
 * The rows of a sheet whose list scrolls by itself (`scrolls={false}`): under
 * tabs that stay put, or opened at one of them.
 */
export function SheetList({
  children,
  opensAt = -1,
}: {
  children: ReactNode;
  /** The place, from 0, of a row to have in view as the list opens. */
  opensAt?: number;
}) {
  const list = useRef<ScrollView>(null);
  const laidOut = useRef<{
    viewport?: number;
    content?: number;
    row?: { y: number; height: number };
    placed?: boolean;
  }>({});
  // Once, when all three are known, and no further than the last row: past
  // the end an iPhone would show nothing.
  const place = (change: typeof laidOut.current) => {
    const { viewport, content, row, placed } = Object.assign(
      laidOut.current,
      change,
    );
    if (placed || !viewport || !content || !row) return;
    laidOut.current.placed = true;
    const y = Math.min(row.y - ROWS_ABOVE * row.height, content - viewport);
    if (y > 0) list.current?.scrollTo({ y, animated: false });
  };
  return (
    <ScrollView
      ref={list}
      testID="sheet-list"
      contentContainerStyle={styles.foot}
      onLayout={({ nativeEvent }) =>
        place({ viewport: nativeEvent.layout.height })
      }
      onContentSizeChange={(_width, content) => place({ content })}
      keyboardShouldPersistTaps="handled"
      indicatorStyle={scrollbar.indicatorOnPhone}
    >
      <View accessibilityRole="list">
        {Children.map(children, (row, index) =>
          index === opensAt ? (
            <View
              onLayout={({ nativeEvent }) => place({ row: nativeEvent.layout })}
            >
              {row}
            </View>
          ) : (
            row
          ),
        )}
      </View>
    </ScrollView>
  );
}

/** The sheet's own edge: its title, and what is in it. */
const SHEET_EDGE = space[5];

/** How far a flush row stops short of the sheet's side. */
export const SHEET_FLUSH = SHEET_EDGE - size.screenInset;

/** What a sheet leaves of the screen's width, each side together. */
export const SHEET_SIDES = (size.screenInset + SHEET_EDGE) * 2;

const styles = StyleSheet.create({
  head: {
    paddingHorizontal: SHEET_EDGE,
    paddingTop: space[4.5],
    paddingBottom: space[3],
  },
  titled: { flexDirection: "row", alignItems: "center", gap: space[3] },
  titles: { flex: 1 },
  // As tall as a line of the title, so the title is where every sheet's is.
  titleEnd: { marginVertical: -space[2] },
  title: { ...text("heading", "bold"), color: color.text },
  meta: { ...text("label"), color: color.textMuted, marginTop: space[0.5] },
  // Sized by what is in it, shrinking to the room there is.
  body: { flexGrow: 0, flexShrink: 1 },
  fixedBody: { flexShrink: 1, minHeight: 0 },
  // In a sheet of a set height the list has all the room over the row, so
  // one that fills (`flex: 1`) has a height to fill.
  filling: { flexGrow: 1 },
  inset: { paddingHorizontal: SHEET_EDGE },
  // A flush row's own inset ends at the sheet's edge.
  flush: { paddingHorizontal: SHEET_FLUSH },
  untitled: { paddingTop: space[4.5] },
  foot: { paddingBottom: space[2] },
  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: SHEET_EDGE,
    paddingTop: space[3],
    paddingBottom: space[3],
  },
  middle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  fact: {
    ...text("label"),
    flexShrink: 1,
    color: color.textMuted,
    // Under the title: the row has its own margin already.
    paddingLeft: SHEET_EDGE - BAR_EDGE,
  },
});
