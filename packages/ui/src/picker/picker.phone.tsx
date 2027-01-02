import { scrollbar, size, space } from "@repo/theme/phone";
import { CONTROL_WORDS } from "@repo/validation";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { EmptyLine } from "../empty-line/empty-line.phone";
import { Group } from "../group/group.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import {
  MenuHeading,
  menuRow,
  MenuRowList,
  OptionBody,
  sheetRow,
} from "../menu-row/menu-row.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { usePickerList } from "../picker-opens/picker-opens.phone";
import { PickerPill, type PickerSize } from "../picker-pill/picker-pill.phone";
import { pressTag } from "../press-name/press-name.phone";
import { SheetSearch } from "../sheet/sheet.phone";
import {
  AGREE_WORD,
  matchingOptions,
  PICKER_SEARCH_PAST,
  pickedOption,
  type PickerListSaid,
  pickerListOf,
  type PickerOneSaid,
  type PickerOption,
  type PickerSaid,
  pickOne,
  pillSays,
} from "./picker.model";

export { matchingOptions, PICKER_SEARCH_PAST };
export type { PickerOption, PickerSize };

type Opens = {
  /** What is being picked: the sheet's title, and the pill's name. "Sort by". */
  label: string;
  size?: PickerSize;
};

/** A picker's pill and the list it opens (`usePickerList`). */
function PillAndList({
  label,
  options,
  searches = false,
  shown,
  guess = false,
  list,
  ...pill
}: Opens &
  Omit<PickerSaid<string>, "options"> & {
    options: { length: number };
    searches?: boolean;
    shown: string | null;
    guess?: boolean;
    lead?: ReactNode;
    list: (beside: boolean, close: () => void) => ReactNode;
  }) {
  const anchor = useRef<View>(null);
  const picker = usePickerList({
    label,
    anchor,
    short: !searches && options.length <= PICKER_SEARCH_PAST,
    list,
  });
  return (
    <>
      <View ref={anchor} collapsable={false} style={styles.anchor}>
        <PickerPill
          {...pill}
          {...pillSays(shown, guess)}
          label={label}
          held={picker.isOpen}
          onPress={picker.open}
        />
      </View>
      {picker.node}
    </>
  );
}

/**
 * Picks one value from a list: the pill shows the current value, and its
 * choices list with a check on it. Picking is the commit: the list closes,
 * with no Save and no Cancel. Never the system's picker wheel.
 *
 * Up to eight choices open in a bubble right under the pill, as web's list
 * opens under its own (Paul, 2026-12-11: short pickers open beside the pill,
 * not in a sheet). Past eight a search line comes with them, so a long list
 * (roles, members, channels) opens in a sheet with room to type and scroll.
 */
export function Picker<T extends string>({
  value,
  onChange,
  onAgree,
  says,
  lead,
  search,
  adds,
  ...opens
}: PickerOneSaid<T> &
  Opens & {
    /**
     * What the pill says for the picked option, where it isn't the option's
     * own words: a search's From reads "From: Jordan" on the pill and "Jordan"
     * in the list.
     */
    says?: (option: PickerOption<T>) => string;
    /** Before the pill's words, in place of the option's own: a mark. */
    lead?: ReactNode;
  }) {
  const { options } = opens;
  const { current, shown } = pickedOption(options, value, says);
  const guess = !!shown && !!onAgree;
  const picker = (
    <PillAndList
      {...opens}
      searches={search !== undefined}
      shown={shown}
      guess={guess}
      lead={lead ?? current?.lead}
      list={(beside, close) => (
        <PickOne
          value={value}
          options={options}
          search={search}
          adds={adds}
          onChange={onChange}
          onAgree={onAgree}
          beside={beside}
          close={close}
        />
      )}
    />
  );
  if (!guess) return picker;
  return (
    <View style={styles.guess}>
      {picker}
      <IconButton
        symbol="check"
        size="small"
        label={`${AGREE_WORD}: ${shown}`}
        track={AGREE_WORD}
        onPress={onAgree}
      />
    </View>
  );
}

/**
 * The list of one value's choices, whatever opened it (a pill, a setting's
 * row, a form's): a pick closes it, and is the commit when it changed.
 */
export function PickOne<T extends string>({
  onChange,
  onAgree,
  close,
  ...list
}: Omit<ComponentProps<typeof PickerList<T>>, "onPick"> & {
  onChange: (value: T) => void;
  onAgree?: () => void;
  close: () => void;
}) {
  return (
    <PickerList
      {...list}
      onPick={pickOne({ value: list.value, onChange, onAgree, close })}
    />
  );
}

/**
 * Picks several values from a list, which stays open and ticks each one as it
 * is pressed; every press is its own commit. `shown` is what the pill says of
 * them: the one picked by name, or how many. Otherwise it is a `Picker`.
 */
export function MultiPicker<T extends string>({
  picked,
  onToggle,
  ...opens
}: PickerSaid<T> &
  Opens & {
    shown: string | null;
    picked: (value: T) => boolean;
    onToggle: (value: T) => void;
  }) {
  return (
    <PillAndList
      {...opens}
      list={(beside) => (
        <PickerList
          value={null}
          options={opens.options}
          checked={picked}
          beside={beside}
          onPick={onToggle}
        />
      )}
    />
  );
}

/**
 * A picker's list: the options, the check, and the search line past eight.
 * Also the sheet a field's plus opens (Ask's attach), which ticks every option
 * already on the field, searches whatever its length, and says what it holds
 * when it holds nothing.
 */
export function PickerList<T extends string>({
  onPick,
  beside = false,
  inline = false,
  fills = false,
  note: over,
  track,
  ...said
}: PickerListSaid<T> & {
  /** Records each press by its value, where the values are written in code. */
  track?: string;
  /** In a pill's bubble: a menu's rows, in from the bubble's edge. */
  beside?: boolean;
  /**
   * Inside something that already scrolls (a sheet with more in it than the
   * list): a short list draws plainly, the scroll around it moving it. Left
   * out, the list scrolls itself, for a sheet that holds only it. Its rows are
   * a group's, as a form's others are (a report's reasons).
   */
  inline?: boolean;
  /** The list takes all the room under its search line, in a tall sheet. */
  fills?: boolean;
  /** Said over the list: part of it couldn't be loaded. */
  note?: string | null;
}) {
  const [query, setQuery] = useState("");
  // The held option that was pressed, which then says why it is held.
  const [asked, setAsked] = useState<T | null>(null);
  const inset = useOwnInset(size.screenInset);
  const { label, checked } = said;
  const list = pickerListOf(said, { query, asked });
  const { searches, runs, note } = list;
  const wears = beside
    ? menuRow()
    : sheetRow(inline && !searches ? size.controlInset : inset);
  const row = (option: PickerOption<T>) => {
    const drawn = list.row(option);
    const { spoken, count, held, detail } = option;
    return (
      <Pressable
        key={option.value}
        {...pressTag(track && `${track}: ${option.value}`)}
        {...wears}
        accessibilityRole={checked ? "checkbox" : "radio"}
        accessibilityLabel={[
          spoken ?? option.label,
          spoken || count === undefined ? null : String(count),
          held ?? detail,
        ]
          .filter(Boolean)
          .join(". ")}
        accessibilityState={{ checked: drawn.checked }}
        onPress={() => {
          setAsked(held ? option.value : null);
          if (held) return;
          selectionHaptic();
          onPick(option.value);
        }}
      >
        <OptionBody {...drawn} reads={beside} />
      </Pressable>
    );
  };
  if (beside || (inline && !searches)) {
    // Eight rows at most, so a plain list: nothing to search. In a bubble it
    // scrolls only once large words make it taller than the screen; `inline`
    // is inside a body that scrolls already, where a virtualized list of its
    // own is one React Native refuses (#8192).
    const rows = said.options.map(row);
    return (
      <View
        style={beside && styles.beside}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {beside ? <MenuRowList>{rows}</MenuRowList> : <Group>{rows}</Group>}
      </View>
    );
  }
  return (
    <>
      {searches ? (
        <SheetSearch
          value={query}
          onChange={setQuery}
          placeholder={said.search ?? CONTROL_WORDS.search}
        />
      ) : null}
      {over ? <EmptyLine line={over} /> : null}
      <View
        style={fills ? styles.fills : searches ? styles.searched : undefined}
      >
        {runs.length === 0 ? (
          note ? (
            <EmptyLine line={note} />
          ) : null
        ) : (
          <FlatList
            // A heading before each run, in the list's own order.
            data={runs.flatMap(({ group, options }) => [
              ...(group === undefined ? [] : [group]),
              ...options,
            ])}
            keyExtractor={(item) =>
              typeof item === "string" ? `heading:${item}` : item.value
            }
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            indicatorStyle={scrollbar.indicatorOnPhone}
            accessibilityRole="radiogroup"
            accessibilityLabel={label}
            initialNumToRender={12}
            renderItem={({ item }) =>
              typeof item === "string" ? (
                <MenuHeading inset={inset}>{item}</MenuHeading>
              ) : (
                row(item)
              )
            }
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  // The pill keeps its own width; the view only gives the bubble a place.
  // Never past what holds it: a long value is cut inside the pill.
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  beside: { flexShrink: 1 },
  guess: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    maxWidth: "100%",
  },
  // With a search line the list keeps one height, so the sheet holds still
  // while what is typed narrows it.
  searched: { height: size.pickerList },
  fills: { flex: 1 },
});
