import { filtersOn } from "@repo/hooks/filter-rows";
import { size, space } from "@repo/theme/phone";
import {
  CONTROL_WORDS,
  filterButtonLabel,
  filtersOn as filtersOnWords,
} from "@repo/validation";
import { type ReactNode, type Ref, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AtInset } from "../edge/edge.phone";
import { emojiText } from "../emoji/emoji.phone";
import { FilterSheet, type PageFilter } from "../filters/filters.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { MenuLine, menuRow, OptionBody } from "../menu-row/menu-row.phone";
import { PickerList, type PickerOption } from "../picker/picker.phone";
import { type Box, openBeside, Popover } from "../popover/popover.phone";
import { pressTag } from "../press-name/press-name.phone";
import { SkeletonLine } from "../skeleton/skeleton.phone";
import { Symbol } from "../symbol/symbol.phone";
import { viewWordLook } from "./view-word.look";
import { type ShownWordSaid, shownWordSays } from "./view-word.model";

const useLook = chapterLook(viewWordLook);

/**
 * One of a page's views: how many are in it, whether they wait on someone
 * (`countTone`), and what it holds where its name alone doesn't say
 * (`detail`).
 */
export type ViewOption<T extends string> = Pick<
  PickerOption<T>,
  "value" | "label" | "count" | "countTone" | "detail"
>;

/**
 * What is showing, as a word with a chevron: `ViewWord`'s own, and the word of
 * a list whose choices are a menu (Chat's channels). On a band of colored card
 * (Calendar's month) a filter is a symbol before it, since the word keeps the
 * card's ink.
 */
export function ShownWord({
  ref,
  words,
  lit = false,
  onBand = false,
  waits = false,
  label,
  says = shownWordSays({ label, words }),
  track,
  open,
  onPress,
}: ShownWordSaid & {
  ref: Ref<View>;
  onBand?: boolean;
  /** Another view has something waiting on someone: a dot. */
  waits?: boolean;
  /** What a screen reader hears, when it is more than that. */
  says?: string;
  /** Its list is open. */
  open: boolean;
  onPress: (event: GestureResponderEvent) => void;
}) {
  const ui = useLook();
  const picks = {
    filtered: lit ? "on" : undefined,
    on: onBand ? "band" : undefined,
  } as const;
  const at = (pressed: boolean) =>
    ui("word", {
      ...picks,
      press: pressed ? "word" : undefined,
      open: open ? "word" : undefined,
    });
  const { color: ink } = colorsOf(at(false));
  const said = ui("words");
  const chevron = ui("chevron", picks);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.anchor, onBand && styles.onBand]}
    >
      <Pressable
        testID={at(false).testID}
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={says}
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={({ pressed }) => [at(pressed).style, styles.touch]}
      >
        {onBand && lit ? (
          <Symbol name="filter" size="small" tint={ink} />
        ) : null}
        <Text {...said} numberOfLines={1} style={[said.style, { color: ink }]}>
          {emojiText(words, "body")}
        </Text>
        <View {...chevron}>
          <Symbol name="expand" size="small" tint={colorsOf(chevron).color} />
        </View>
        {waits ? <View {...ui("waits")} /> : null}
      </Pressable>
    </View>
  );
}

/**
 * The view someone is in, as a word with a chevron: a page's second line, or
 * a section's (#9141). A press opens the rest beside it, with a check on this
 * one, as Things' and Notion's own names open their views. It is the only way
 * a phone page changes view: nothing here is a row of tabs or a switch.
 *
 * The page's filters are in the same list, so there is one place that says
 * what is showing. With any on, the word says how many in the chapter's
 * color, so nobody has to remember what they picked. While another view has
 * something waiting on someone, a dot in the warning color says to look.
 */
export function ViewWord<T extends string>({
  views = [],
  value,
  onChange,
  onAgain,
  label,
  track,
  filter,
}: {
  /** Fewer than two and there is nothing to pick: only the filter is left. */
  views?: readonly ViewOption<T>[];
  value?: T;
  onChange?: (value: T) => void;
  /** The one already shown, picked again. */
  onAgain?: () => void;
  /** What the views are of, for a screen reader: "Calendar views". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** The page's filters, the last row of the same list. */
  filter?: PageFilter;
}) {
  const word = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const [filtering, setFiltering] = useState(false);
  const picks = views.length > 1;
  if (!picks && !filter) return null;
  const shown = picks ? views.find((view) => view.value === value) : undefined;
  const on = filter ? filtersOn(filter.rows).length : 0;
  const waits = views.find(
    (view) => view.countTone === "warn" && view.value !== value,
  );
  const words = [
    shown?.label,
    on > 0 ? filtersOnWords(on) : shown ? null : CONTROL_WORDS.filter,
  ].filter(Boolean);
  const close = () => setAt(null);
  const openFilter = () => setFiltering(true);
  return (
    <>
      <ShownWord
        ref={word}
        words={words.join(" · ")}
        lit={on > 0}
        waits={waits !== undefined}
        label={label}
        says={[
          picks ? label : null,
          ...words,
          waits ? `${waits.label} ${waits.count}` : null,
        ]
          .filter(Boolean)
          .join(", ")}
        track={track ?? label}
        open={at !== null || filtering}
        onPress={() => (picks ? openBeside(word.current, setAt) : openFilter())}
      />
      <Popover at={at} label={label} onClose={close} align="start">
        <PickerList
          beside
          label={label}
          value={value ?? null}
          options={views}
          track={track ?? label}
          onPick={(next) => {
            close();
            if (next === value) onAgain?.();
            else onChange?.(next);
          }}
        />
        {filter ? (
          <>
            <MenuLine />
            <Pressable
              {...menuRow()}
              {...pressTag("Filter")}
              accessibilityRole="button"
              accessibilityLabel={filterButtonLabel(on)}
              onPress={() => {
                close();
                openFilter();
              }}
            >
              <OptionBody
                label={CONTROL_WORDS.filter}
                count={on > 0 ? on : undefined}
                end="filter"
              />
            </Pressable>
          </>
        ) : null}
      </Popover>
      {filter ? (
        <FilterSheet
          filter={filter}
          open={filtering}
          onClose={() => setFiltering(false)}
        />
      ) : null}
    </>
  );
}

/** Its place, held, while what a page's views are is still on its way. */
export function ViewWordComing() {
  return (
    <View style={[styles.touch, styles.coming]}>
      <SkeletonLine width="short" />
    </View>
  );
}

/**
 * A page's sections one at a time, under the word that says which. Only the
 * one shown is mounted.
 */
export function ViewSections<T extends string>({
  sections,
  value,
  onChange,
  label,
  track,
}: {
  sections: readonly (ViewOption<T> & { content: ReactNode })[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  track?: string;
}) {
  const shown = sections.find((section) => section.value === value);
  return (
    <View style={styles.sections}>
      <AtInset>
        <ViewWord
          label={label}
          track={track}
          views={sections}
          value={value}
          onChange={onChange}
        />
      </AtInset>
      {shown?.content}
    </View>
  );
}

const styles = StyleSheet.create({
  // As wide as its words, so its list opens under them.
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  // On a band it is level with the month.
  onBand: { alignSelf: "center" },
  touch: { minHeight: size.touch },
  coming: { width: "40%", justifyContent: "center" },
  sections: { gap: space[2] },
});
