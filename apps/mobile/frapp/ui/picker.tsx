import {
  type ComponentProps,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import { CONTROL_WORDS, nothingMatchesLine } from "@repo/validation";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import {
  color,
  opacity,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import type { PhoneControlSize } from "@repo/ui/control-size";
import { BAR_WORD_LEAST } from "./bar-words";
import { useOwnInset } from "@repo/ui/phone/edge";
import { emojiText } from "@repo/ui/phone/emoji";
import { MenuRowList } from "@repo/ui/phone/menu-row";
import { useFieldControl } from "@repo/ui/phone/field-control";
import { PLATE_INK, useOnPlate } from "@repo/ui/phone/stands-on";
import { pressTag } from "@repo/ui/phone/press-name";
import { usePickerList } from "./picker-opens";
import { Group } from "@repo/ui/phone/group";
import { SheetSearch } from "./sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";

/**
 * A picker's pill is a button with a chevron (#8315): `large` (44) standing
 * on its own, `small` (32) inside a row or a line of chips.
 */
export type PickerSize = PhoneControlSize;

/** A small pill answers a touch across 44; a large one is 44 already. */
const SMALL_PILL_REACH = touchReach(size.controlSmall, {
  sideways: space[1.5],
});

type PickerPillProps = {
  /** The current value's own label, or `null` when nothing is picked. */
  shown: string | null;
  /** What the dashed pill says while nothing is picked: "Add a time". */
  placeholder?: string;
  /** What is being picked, for a screen reader: "Sort by". Inside a `Field`, its label. */
  label?: string;
  /** `large` is 44 tall, `small` 32. Either way the touch area is 44. */
  size?: PickerSize;
  /** A dot, a small face, a symbol before the value. */
  lead?: ReactNode;
  /** Its sheet is open. */
  held?: boolean;
  disabled?: boolean;
  /**
   * Outlined dashed with a value: one Frapp filled in, not one the person
   * picked (a suggested task's guessed who or day, #7289).
   */
  dashed?: boolean;
  /** Outlined in the warning tone: asked for and still missing. */
  warn?: boolean;
  onPress: () => void;
};

/**
 * The pill every picker shows its value on: the value and a chevron, drawn
 * as the quiet `Button` is, in the same fill, height and words, so a
 * dropdown beside a button never differs from it (Paul, 2026-12-19, #8315).
 * While
 * nothing is picked it is the same pill, dashed, with its placeholder in
 * muted words and the chevron kept (the boards' `.chip.pk` and
 * `.chip.pk.mty`; R9bPhones' status, "Online"), as on web (#6681).
 *
 * Inside a `Field` it takes the field's label and its error, as a text
 * field does (`useControl` in `@repo/ui/phone/field-control`): a screen reader hears "Ends,
 * Friday, December 11, Pick a date after the start", and the edge takes the
 * error's colour.
 */
export function PickerPill({
  shown,
  placeholder,
  label,
  size: step = "large",
  lead,
  held = false,
  disabled = false,
  dashed = false,
  warn = false,
  onPress,
}: PickerPillProps) {
  const field = useFieldControl();
  const plate = useOnPlate();
  const ink = plate && PLATE_INK[plate];
  const empty = shown === null;
  const words = shown ?? placeholder ?? "";
  const name = label ?? field?.label;
  const spoken = name ? `${name}, ${words}` : words;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={field?.error ? `${spoken}, ${field.error}` : spoken}
      accessibilityState={{ expanded: held, disabled }}
      disabled={disabled}
      hitSlop={step === "small" ? SMALL_PILL_REACH : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        step === "small" && styles.pillSmall,
        ink && { backgroundColor: ink.under },
        (empty || dashed) && styles.pillEmpty,
        warn && styles.pillWarn,
        field?.invalid && styles.pillInvalid,
        (pressed || held) && styles.pillHeld,
        ink && empty && { borderColor: ink.quiet },
        disabled && styles.disabled,
      ]}
    >
      {lead}
      <Text
        numberOfLines={1}
        // A date keeps its day on a narrow phone.
        adjustsFontSizeToFit
        minimumFontScale={BAR_WORD_LEAST}
        style={[
          step === "small" ? styles.valueSmall : styles.value,
          empty && styles.placeholder,
          ink && { color: ink.words },
        ]}
      >
        {words}
      </Text>
      <View style={styles.chevron}>
        <Symbol
          name="expand"
          size="small"
          tint={ink?.quiet ?? color.textMuted}
        />
      </View>
    </Pressable>
  );
}

export type PickerOption<T extends string> = {
  value: T;
  label: string;
  /** A second, quieter line. */
  detail?: string;
  /** A dot, a face, a symbol. */
  lead?: ReactNode;
  /** How many it holds, after its words: a list's or a role's members (#8315). */
  count?: number;
  /** A count that asks for action, in the warning color. */
  countTone?: "warn";
  /** All of the row for a screen reader, when its label and count aren't. */
  spoken?: string;
  /**
   * Why picking it does nothing now (the last role a `MultiPicker` keeps).
   * Said under the option once it is pressed.
   */
  held?: string;
  /**
   * The heading of the run of options it starts or continues: Ask's event
   * list reads "Coming up", then "Earlier", as web's does.
   */
  group?: string;
};

/** Past this many options a picker shows its search line. */
export const PICKER_SEARCH_PAST = 8;

/**
 * The options a search line leaves: every word typed starts a word of the
 * label or the detail, case and accents ignored, the rule every other
 * picker in both apps matches by (`matchesWordStarts`): "vi pre" finds
 * "Vice President".
 */
export function matchingOptions<T extends string>(
  options: readonly PickerOption<T>[],
  query: string,
): readonly PickerOption<T>[] {
  return options.filter((option) => optionMatchesSearch(option, query));
}

type PickerProps<T extends string> = {
  value: T | null;
  onChange: (value: T) => void;
  options: readonly PickerOption<T>[];
  /** What the dashed pill says while nothing is picked. */
  placeholder?: string;
  /** What is being picked: the sheet's title, and the pill's name. "Sort by". */
  label: string;
  size?: PickerSize;
  disabled?: boolean;
  /**
   * What the pill says for the picked option, where it isn't the option's
   * own words, as web's `says`: a search's From reads "From: Jordan" on the
   * pill and "Jordan" in the list.
   */
  says?: (option: PickerOption<T>) => string;
  /** Before the pill's words, in place of the option's own: a mark. */
  lead?: ReactNode;
};

/**
 * Picks one value from a list: the pill shows the current
 * value, and its choices list with a check on the current one. Picking is
 * the commit: the list closes, with no Save and no Cancel. Never the
 * system's picker wheel.
 *
 * Up to eight choices open in a bubble right under the pill, as web's list
 * opens under its pill and Expedia's sort opens under its own (Paul,
 * 2026-12-11: short pickers open beside the pill, not in a sheet). Past
 * eight a search line comes with them, so a long list (roles, members,
 * channels) opens in a sheet with room to type and scroll.
 */
export function Picker<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  label,
  size: step = "large",
  disabled = false,
  says,
  lead,
}: PickerProps<T>) {
  const current = options.find((option) => option.value === value) ?? null;
  return (
    <PillAndList
      label={label}
      pill={{
        shown: current ? (says?.(current) ?? current.label) : null,
        placeholder,
        size: step,
        lead: lead ?? current?.lead,
        disabled,
      }}
      short={options.length <= PICKER_SEARCH_PAST}
      list={(beside, close) => (
        <PickOne
          value={value}
          options={options}
          onChange={onChange}
          beside={beside}
          close={close}
        />
      )}
    />
  );
}

/**
 * The list of one value's choices, whatever opened it (a pill, a setting's
 * row, a form's): a pick closes it, and is the commit when it changed.
 */
export function PickOne<T extends string>({
  onChange,
  close,
  ...list
}: Omit<ComponentProps<typeof PickerList<T>>, "onPick"> & {
  onChange: (value: T) => void;
  close: () => void;
}) {
  return (
    <PickerList
      {...list}
      onPick={(next) => {
        close();
        if (next !== list.value) onChange(next);
      }}
    />
  );
}

/**
 * Picks several values from a list, which stays open and ticks each one as it
 * is pressed; every press is its own commit. `shown` is what the pill says of
 * them: the one picked by name, or how many. Otherwise it is a `Picker`, and
 * the twin of web's.
 */
export function MultiPicker<T extends string>({
  shown,
  picked,
  onToggle,
  options,
  placeholder,
  label,
  size: step = "large",
  disabled = false,
}: Pick<
  PickerProps<T>,
  "options" | "placeholder" | "label" | "size" | "disabled"
> & {
  shown: string | null;
  picked: (value: T) => boolean;
  onToggle: (value: T) => void;
}) {
  return (
    <PillAndList
      label={label}
      pill={{ shown, placeholder, size: step, disabled }}
      short={options.length <= PICKER_SEARCH_PAST}
      list={(beside) => (
        <PickerList
          value={null}
          options={options}
          checked={picked}
          beside={beside}
          onPick={onToggle}
        />
      )}
    />
  );
}

/** A picker's pill and the list it opens (`usePickerList`). */
function PillAndList({
  label,
  pill,
  short,
  list,
}: {
  label: string;
  pill: Omit<PickerPillProps, "label" | "held" | "onPress">;
  short: boolean;
  list: (beside: boolean, close: () => void) => ReactNode;
}) {
  const anchor = useRef<View>(null);
  const picker = usePickerList({ label, anchor, short, list });
  return (
    <>
      <View ref={anchor} collapsable={false} style={styles.anchor}>
        <PickerPill
          {...pill}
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
 * A picker's list: the options, the check, and the search line past eight.
 * Also the sheet a field's plus opens (Ask's attach), which ticks every
 * option already on the field, searches whatever its length, and says what
 * it holds when it holds nothing, as web's list does.
 */
export function PickerList<T extends string>({
  value,
  options,
  onPick,
  beside = false,
  inline = false,
  fills = false,
  checked,
  search,
  empty,
  note,
  label,
  track,
}: {
  value: T | null;
  options: readonly PickerOption<T>[];
  onPick: (value: T) => void;
  /** Records each press by its value, where the values are written in code. */
  track?: string;
  /** Ticks each option this says is picked, in place of `value`'s one. */
  checked?: (value: T) => boolean;
  /** The search line's words, shown whatever the list's length. */
  search?: string;
  /**
   * What the list says when it holds nothing at all; empty while what it
   * holds is still on its way.
   */
  empty?: string;
  /** What is being picked, for a screen reader, where no title says it. */
  label?: string;
  /** In a pill's bubble: menu-sized rows, inset from the bubble's edge. */
  beside?: boolean;
  /**
   * Inside something that already scrolls (a sheet with more in it than
   * the list): a short list draws plainly, the scroll around it moving it.
   * Left out, the list scrolls itself, for a sheet that holds only it.
   * Its rows are a group's, as a form's others are (a report's reasons).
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
  // The check's room is kept, so counts line up down the list.
  const counts = options.some((option) => option.count !== undefined);
  const searches = search !== undefined || options.length > PICKER_SEARCH_PAST;
  const shown = useMemo(
    () => matchingOptions(options, query),
    [options, query],
  );
  const emptyLine =
    query.trim() || empty === undefined ? nothingMatchesLine(query) : empty;
  // A heading row before each run of a group, in the list's own order.
  const items = useMemo(() => {
    const out: (PickerOption<T> | { heading: string })[] = [];
    let group: string | undefined;
    for (const option of shown) {
      if (option.group !== undefined && option.group !== group) {
        out.push({ heading: option.group });
      }
      group = option.group;
      out.push(option);
    }
    return out;
  }, [shown]);
  const row = (item: PickerOption<T>) => {
    const picked = checked ? checked(item.value) : item.value === value;
    const detail = item.held && asked === item.value ? item.held : item.detail;
    return (
      <Pressable
        key={item.value}
        {...pressTag(track && `${track}: ${item.value}`)}
        accessibilityRole={checked ? "checkbox" : "radio"}
        accessibilityLabel={[
          item.spoken ?? item.label,
          item.spoken || item.count === undefined ? null : String(item.count),
          item.held ?? item.detail,
        ]
          .filter(Boolean)
          .join(". ")}
        accessibilityState={{ checked: picked }}
        onPress={() => {
          setAsked(item.held ? item.value : null);
          if (item.held) return;
          selectionHaptic();
          onPick(item.value);
        }}
        style={({ pressed }) => [
          styles.option,
          beside
            ? styles.optionBeside
            : { paddingHorizontal: inline ? size.controlInset : inset },
          pressed && styles.optionHeld,
        ]}
      >
        {item.lead}
        <View style={beside ? styles.optionWordsBeside : styles.optionWords}>
          <Text
            numberOfLines={1}
            style={picked ? styles.optionPicked : styles.optionLabel}
          >
            {emojiText(item.label, "bodyLarge")}
          </Text>
          {detail ? (
            // What a choice means is read whole where there is room for it.
            <Text
              numberOfLines={beside ? undefined : 1}
              style={styles.optionDetail}
            >
              {detail}
            </Text>
          ) : null}
        </View>
        {item.count === undefined ? null : (
          <Text
            style={[
              styles.optionCount,
              item.countTone === "warn" && styles.optionCountWarn,
            ]}
          >
            {item.count}
          </Text>
        )}
        {picked ? (
          <Symbol name="check" size="small" tint={color.text} />
        ) : counts ? (
          <View style={styles.checkRoom} />
        ) : null}
      </Pressable>
    );
  };
  if (beside || (inline && !searches)) {
    // Eight rows at most, so a plain list: nothing to search. In a bubble it
    // scrolls only once large words make it taller than the screen; `inline` is a list inside a body that
    // scrolls already, where a virtualized list of its own is one React
    // Native refuses (#8192).
    const rows = options.map(row);
    return (
      <View
        style={beside && styles.listBeside}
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
          placeholder={search ?? CONTROL_WORDS.search}
        />
      ) : null}
      {note ? <EmptyLine line={note} /> : null}
      {/* With a search line the list keeps one height, so the sheet holds
          still while what is typed narrows it. */}
      <View
        style={
          fills ? styles.fills : searches ? styles.listSearched : undefined
        }
      >
        {shown.length === 0 ? (
          emptyLine ? (
            <EmptyLine line={emptyLine} />
          ) : null
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) =>
              "heading" in item ? `heading:${item.heading}` : item.value
            }
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            indicatorStyle={scrollbar.indicatorOnPhone}
            accessibilityRole="radiogroup"
            accessibilityLabel={label}
            initialNumToRender={12}
            renderItem={({ item }) =>
              "heading" in item ? (
                <Text
                  accessibilityRole="header"
                  style={[styles.heading, { paddingHorizontal: inset }]}
                >
                  {item.heading}
                </Text>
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
  listBeside: { flexShrink: 1 },
  // The quiet button's shape and fill (`./button`), with a chevron. The edge
  // is kept, clear, so an empty, warned or wrong pill draws one without
  // growing.
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space[1.5],
    height: size.controlLarge,
    paddingLeft: space[5],
    paddingRight: space[4],
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  // The softer edge, as a text field's (#6681): the line under it carries the alarm.
  pillInvalid: { borderColor: color.badEdge },
  pillSmall: {
    height: size.controlSmall,
    paddingLeft: space[3],
    paddingRight: space[2.5],
  },
  // Nothing picked: the dashed edge, no fill.
  pillEmpty: {
    borderStyle: "dashed",
    borderColor: color.controlEdge,
    backgroundColor: color.clear,
  },
  pillWarn: { borderColor: color.warnEdge },
  pillHeld: { backgroundColor: color.fillControlPressed },
  disabled: { opacity: opacity.disabled },
  value: { flexShrink: 1, ...text("body", "bold"), color: color.text },
  valueSmall: {
    flexShrink: 1,
    ...text("label", "bold"),
    color: color.text,
  },
  placeholder: { color: color.textMuted },
  chevron: { flexShrink: 0 },
  listSearched: { height: size.pickerList },
  fills: { flex: 1 },
  // The pill keeps its own width; the view only gives the bubble a place.
  // Never past what holds it: a long value is cut inside the pill.
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    // Its sides are the sheet's one edge, under its title (#6706): the
    // rows' own inset, or none where the sheet's body stands at it already.
    minHeight: size.row,
    paddingVertical: space[1.5],
  },
  // In a pill's bubble the rows are a menu's: shorter, inset, rounded.
  optionBeside: {
    minHeight: size.controlLarge,
    paddingHorizontal: space[3.5],
    borderRadius: radius.group,
  },
  optionHeld: { backgroundColor: color.fillHover },
  // Grows and shrinks from its own width, so the bubble sizes to its rows.
  optionWordsBeside: { flexGrow: 1, flexShrink: 1 },
  optionWords: { flex: 1 },
  optionLabel: { ...text("bodyLarge", "medium"), color: color.text },
  optionPicked: { ...text("bodyLarge", "semibold"), color: color.text },
  optionDetail: { ...text("meta"), color: color.textMuted },
  optionCount: {
    ...text("bodyLarge", "semibold"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  optionCountWarn: { color: color.warn },
  checkRoom: { width: size.iconSmall },
  // A run's heading, as a sheet's section heading reads.
  heading: {
    ...text("meta", "semibold"),
    color: color.textMuted,
    paddingTop: space[3],
    paddingBottom: space[1],
  },
});
