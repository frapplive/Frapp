import { Fragment, forwardRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  BottomSheetModal,
  BottomSheetTextInput,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignetTokens } from "@repo/theme/signet";
import { fieldTypeRole, typeRole, useFrappTheme } from "@/lib/theme";
import { useChapterBranding } from "@/lib/chapter-branding";
import { CheckGlyph } from "@/components/control-glyphs";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetHeader,
  SheetScrim,
  SHEET_STACK_BEHAVIOR,
  useSheetBackgroundStyle,
  useSheetClose,
  useSheetTopInset,
} from "@/components/sheet-scaffold";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";

export interface SheetOption {
  /** What `onSelect` receives; `null` is the "any" choice. */
  value: string | null;
  label: string;
  /** A small glyph before the label (a pin, a star). */
  mark?: ReactNode;
  /**
   * A second line under the label, in the caption role (#5318): the study
   * zone picker's "You're here · 1 pt / hour". A row with one sets its label
   * in the label role, so the two lines read as a title and its detail.
   */
  detail?: ReactNode;
  /**
   * A heading drawn above this row, starting a section of the list: the
   * task form's From splits Tiers, Roles and Pledge classes (#5473), as a select
   * splits two kinds (`components.md` § select).
   */
  heading?: string;
  /** What a screen reader hears for the row; the label when absent. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/**
 * How tall a list the sheet sizes to its rows, in single-line rows; past it
 * the sheet stops growing and scrolls, at a fixed detent with the sheet-aware
 * list inside, since one sheet cannot be both (`spec/ui/mobile/patterns.md`
 * § Bottom sheets). A row with a second line counts as
 * {@link TWO_LINE_ROW_WEIGHT} of one, so eight one-line rows or six two-line
 * ones still fit a small phone. One rule for every pick-one sheet (#5318).
 *
 * The study zone picker, which had its own copy of this switch until then,
 * is why it exists: it passed a fixed `["55%"]` detent with gorhom v5's
 * dynamic sizing left on, which adds a content-height detent measured before
 * the list lays out, so it opened at the height of its title with the zones
 * cut off below the screen edge (Paul's screenshot, 2026-11-12).
 */
export const MAX_ROWS_SIZED_TO_CONTENT = 8;
export const TWO_LINE_ROW_WEIGHT = 4 / 3;

/** Whether a list of these rows opens sized to them rather than scrolling. */
export function fitsContent(options: readonly SheetOption[]): boolean {
  const height = options.reduce(
    (sum, option) =>
      sum +
      (option.detail ? TWO_LINE_ROW_WEIGHT : 1) +
      (option.heading ? 1 : 0),
    0,
  );
  return height <= MAX_ROWS_SIZED_TO_CONTENT + 1e-9;
}
const LONG_LIST_SNAP_POINTS = ["70%"];

/**
 * The sheet props for a list that {@link fitsContent} sized: dynamic sizing
 * for one that fits, else the fixed {@link LONG_LIST_SNAP_POINTS} detent with
 * a scroller inside. Shared by every pick-one sheet (the event form's Type
 * sheet too), so they all stop growing at the same height.
 */
export function pickSheetSizing(fits: boolean) {
  return fits
    ? ({ enableDynamicSizing: true } as const)
    : ({
        enableDynamicSizing: false,
        snapPoints: LONG_LIST_SNAP_POINTS,
      } as const);
}

/**
 * One pick from a short list, in a sheet sized to it (#5278): a titled list
 * of rows with a check on the current one, applied and closed on the tap.
 * Google Drive's Type, People and Modified chips and its sort control open
 * this same sheet on a phone, as Files' and Dropbox's sort menus do: the
 * choice is one tap from the screen and one more in the sheet, never a row
 * of chips to scroll.
 */
export const OptionSheet = forwardRef<
  BottomSheetModal,
  {
    title: string;
    options: readonly SheetOption[];
    selected: string | null;
    /** The pick. The sheet closes itself after it, so the host doesn't dismiss. */
    onSelect: (value: string | null) => void;
    /**
     * Several picks instead of one (a prospect's tags, #5924): a check on
     * each value listed here, and a tap that hands `onSelect` the row to put
     * on or take off while the sheet stays up, as Gmail's label picker does.
     * `selected` is ignored.
     */
    checked?: readonly string[];
    /** The sheet closed, however it closed. */
    onDismiss?: () => void;
    /**
     * A search field under the title once the list runs past
     * {@link MAX_ROWS_SIZED_TO_CONTENT} rows (rulebook § 9: "search appears
     * past 8 options"), named by this placeholder: a prospect's owner picked
     * from the whole roster (#5934). It matches the rows' labels, ignoring
     * case, and keeps any row whose value is `null` (the "none" choice).
     */
    searchPlaceholder?: string;
  }
>(function OptionSheet(
  { title, options, selected, onSelect, onDismiss, checked, searchPlaceholder },
  ref,
) {
  const closeSheet = useSheetClose(ref);
  const { tokens } = useFrappTheme();
  const { accent } = useChapterBranding();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const backgroundStyle = useSheetBackgroundStyle();
  const sheetTopInset = useSheetTopInset();
  const fits = fitsContent(options);
  const bottomPad = { paddingBottom: insets.bottom + tokens.spacing.md };
  const [query, setQuery] = useState("");
  const searchable = searchPlaceholder !== undefined && !fits;
  const needle = searchable ? query.trim().toLowerCase() : "";
  const shown = needle
    ? options.filter(
        (option) =>
          option.value === null || option.label.toLowerCase().includes(needle),
      )
    : options;

  const many = checked !== undefined;
  const rows = shown.map((option, index) => {
    const on = many
      ? option.value !== null && checked.includes(option.value)
      : option.value === selected;
    const row = (
      <Pressable
        // Prefixed, so a value that reads "any" (a folder a chapter named
        // so) can't share the none row's key.
        key={option.value === null ? "none" : `value:${option.value}`}
        accessibilityRole={many ? "checkbox" : "radio"}
        accessibilityState={{ checked: on }}
        accessibilityLabel={option.accessibilityLabel ?? option.label}
        accessibilityHint={option.accessibilityHint}
        onPress={() => {
          onSelect(option.value);
          if (!many) closeSheet();
        }}
        style={({ pressed }) => [
          styles.row,
          index === shown.length - 1 ? styles.rowLast : null,
          pressed ? styles.rowPressed : null,
        ]}
      >
        {option.mark ? <View style={styles.mark}>{option.mark}</View> : null}
        {option.detail ? (
          <View style={styles.twoLine}>
            {/* A name may wrap: zones that share a long prefix stay
                distinguishable, as they were in the zone picker's own rows. */}
            <Text style={styles.title}>{option.label}</Text>
            <Text style={styles.detail}>{option.detail}</Text>
          </View>
        ) : (
          <Text
            numberOfLines={1}
            style={[styles.label, on ? styles.labelOn : null]}
          >
            {option.label}
          </Text>
        )}
        {on ? <CheckGlyph color={accent} size={20} /> : null}
      </Pressable>
    );
    return option.heading ? (
      <Fragment key={option.value ?? "any"}>
        <Text accessibilityRole="header" style={styles.heading}>
          {option.heading}
        </Text>
        {row}
      </Fragment>
    ) : (
      row
    );
  });

  return (
    <BottomSheetModal
      ref={ref}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      topInset={sheetTopInset}
      {...pickSheetSizing(fits)}
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
      keyboardBehavior={searchable ? "interactive" : undefined}
      onDismiss={() => {
        setQuery("");
        onDismiss?.();
      }}
    >
      <SheetBackToClose onClose={closeSheet} />
      {fits ? (
        <BottomSheetView
          accessibilityRole={many ? undefined : "radiogroup"}
          onAccessibilityEscape={closeSheet}
          style={[styles.body, bottomPad]}
        >
          <SheetHeader title={title} />
          {rows}
        </BottomSheetView>
      ) : (
        <BottomSheetScrollView
          accessibilityRole={many ? undefined : "radiogroup"}
          onAccessibilityEscape={closeSheet}
          contentContainerStyle={[styles.body, bottomPad]}
          keyboardShouldPersistTaps="handled"
        >
          <SheetHeader title={title} />
          {searchable ? (
            <BottomSheetTextInput
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder}
              placeholderTextColor={tokens.color.text.muted}
              accessibilityLabel={searchPlaceholder}
              autoCorrect={false}
              returnKeyType="search"
              style={styles.search}
            />
          ) : null}
          {rows}
          {needle && !shown.some((option) => option.value !== null) ? (
            // A search that matched nothing is one line where the rows were
            // (P1.3).
            <Text
              style={styles.miss}
            >{`No matches for "${query.trim()}".`}</Text>
          ) : null}
        </BottomSheetScrollView>
      )}
    </BottomSheetModal>
  );
});

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    body: {
      paddingHorizontal: tokens.spacing.lg,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      minHeight: tokens.touch.minimum,
      paddingVertical: tokens.spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: tokens.color.border.hairline,
    },
    search: {
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      borderColor: tokens.color.border.control,
      backgroundColor: tokens.color.surface.surface1,
      paddingHorizontal: tokens.spacing.md,
      minHeight: tokens.touch.minimum,
      marginBottom: tokens.spacing.sm,
      // Single-line: no lineHeight, or iOS sits the text low.
      ...fieldTypeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    miss: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
      paddingVertical: tokens.spacing.sm,
    },
    heading: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.mutedForeground,
      paddingTop: tokens.spacing.md,
      paddingBottom: tokens.spacing.xs,
    },
    rowLast: {
      borderBottomWidth: 0,
    },
    rowPressed: {
      opacity: 0.7,
    },
    mark: {
      width: 16,
      alignItems: "center",
    },
    label: {
      flex: 1,
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    labelOn: {
      ...typeRole(tokens.typography.role.label),
    },
    twoLine: {
      flex: 1,
    },
    title: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    detail: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      marginTop: 2,
    },
  });
}
