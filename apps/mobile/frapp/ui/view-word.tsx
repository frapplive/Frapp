import { type ReactNode, type Ref, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CONTROL_WORDS, filterButtonLabel, filtersOn } from "@repo/validation";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { Beside, type Box, openBeside } from "./beside";
import { FilterSheet, type PageFilter } from "./filter-button";
import { PickerList, type PickerOption } from "./picker";
import { emojiText } from "./emoji";
import { pressTag } from "./press-name";
import { useAccent } from "./provider";
import { SkeletonLine } from "./states";
import { Symbol } from "./symbol";

/**
 * One of a page's views: how many are in it, whether they wait on someone
 * (`countTone`), and what it holds where its name alone doesn't say
 * (`detail`).
 */
export type ViewOption<T extends string> = Pick<
  PickerOption<T>,
  "value" | "label" | "count" | "countTone" | "detail"
>;

type ViewWordProps<T extends string> = {
  /** Fewer than two and there is nothing to pick: only the filter is left. */
  views?: readonly ViewOption<T>[];
  value?: T;
  onChange?: (value: T) => void;
  /** The one already shown, picked again. */
  onAgain?: () => void;
  /** What the views are of, for a screen reader: "Calendar views". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /**
   * The page's filters, the last row of the same list: their rows for the
   * plain sheet, or `onOpen` for a page with a sheet of its own.
   */
  filter?: PageFilter | { count: number; onOpen: () => void };
};

/**
 * What is showing, as a word with a chevron: `ViewWord`'s own, and the word of
 * a list whose choices are a menu (Chat's channels). `lit` is the chapter's
 * color, while a filter narrows it. On colored card (Calendar's month) it is
 * `ink`, and a filter is a symbol before it.
 */
export function ShownWord({
  ref,
  words,
  lit = false,
  ink,
  waits = false,
  label,
  track,
  open,
  onPress,
}: {
  ref: Ref<View>;
  words: string;
  lit?: boolean;
  ink?: string;
  /** A dot: another view has something waiting on someone. */
  waits?: boolean;
  label: string;
  track: string;
  /** Its list is open. */
  open: boolean;
  onPress: (event: GestureResponderEvent) => void;
}) {
  const accent = useAccent();
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.anchor, ink !== undefined && styles.onBand]}
    >
      <Pressable
        testID="view-word"
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={({ pressed }) => [
          styles.word,
          (pressed || open) && styles.pressed,
        ]}
      >
        {ink && lit ? <Symbol name="filter" size="small" tint={ink} /> : null}
        <Text
          numberOfLines={1}
          style={[
            styles.words,
            ink ? { color: ink } : lit && { color: accent.text },
          ]}
        >
          {emojiText(words, "body")}
        </Text>
        <Symbol
          name="expand"
          size="small"
          tint={ink ?? (lit ? accent.text : color.textMuted)}
        />
        {waits ? <View style={styles.waits} /> : null}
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
}: ViewWordProps<T>) {
  const word = useRef<View>(null);
  const accent = useAccent();
  const [at, setAt] = useState<Box | null>(null);
  const [filtering, setFiltering] = useState(false);
  const picks = views.length > 1;
  if (!picks && !filter) return null;
  const shown = picks ? views.find((view) => view.value === value) : undefined;
  const on = filter?.count ?? 0;
  const waits = views.find(
    (view) => view.countTone === "warn" && view.value !== value,
  );
  const words = [
    shown?.label,
    on > 0 ? filtersOn(on) : shown ? null : CONTROL_WORDS.filter,
  ].filter(Boolean);
  const close = () => setAt(null);
  const openFilter = () =>
    filter && "onOpen" in filter ? filter.onOpen() : setFiltering(true);
  return (
    <>
      <ShownWord
        ref={word}
        words={words.join(" · ")}
        lit={on > 0}
        waits={waits !== undefined}
        label={[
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
      <Beside at={at} label={label} onClose={close} align="start">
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={filterButtonLabel(on)}
            {...pressTag("Filter")}
            onPress={() => {
              close();
              openFilter();
            }}
            style={({ pressed }) => [styles.filter, pressed && styles.held]}
          >
            <Text style={styles.filterWords}>{CONTROL_WORDS.filter}</Text>
            {on > 0 ? (
              <Text style={[styles.filterCount, { color: accent.text }]}>
                {on}
              </Text>
            ) : null}
            <Symbol name="filter" size="small" tint={color.textMuted} />
          </Pressable>
        ) : null}
      </Beside>
      {filter && "rows" in filter ? (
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
    <View style={[styles.word, styles.coming]}>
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
      <View style={styles.inset}>
        <ViewWord
          label={label}
          track={track}
          views={sections}
          value={value}
          onChange={onChange}
        />
      </View>
      {shown?.content}
    </View>
  );
}

const styles = StyleSheet.create({
  // As wide as its words, so its list opens under them.
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  // On a band it is level with the month.
  onBand: { alignSelf: "center" },
  word: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: size.touch,
  },
  pressed: { opacity: opacity.pressed },
  words: { flexShrink: 1, ...text("body", "semibold"), color: color.text },
  waits: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.warn,
  },
  coming: { width: "40%" },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.controlLarge,
    marginTop: space[1],
    paddingHorizontal: space[3.5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  held: { backgroundColor: color.fillHover },
  filterWords: { flex: 1, ...text("bodyLarge", "medium"), color: color.text },
  filterCount: {
    ...text("bodyLarge", "semibold"),
    fontVariant: ["tabular-nums"],
  },
  sections: { gap: space[2] },
  inset: { paddingHorizontal: size.screenInset },
});
