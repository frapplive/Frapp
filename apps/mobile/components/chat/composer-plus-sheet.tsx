import {
  forwardRef,
  useCallback,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import { Path, Rect, Text as SvgText } from "react-native-svg";
import type {
  PlusMenuCommand,
  PlusMenuModel,
} from "@repo/chat-core/plus-menu";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetHeader,
  SheetScrim,
  SHEET_STACK_BEHAVIOR,
  useSheetBackgroundStyle,
  useGuardedSheetRef,
  useSheetClose,
  useSheetTopInset,
} from "@/components/sheet-scaffold";
import {
  EventsGlyph,
  GlyphFrame,
  glyphPaint,
  PhotoGlyph,
  TabGlyph,
  TasksGlyph,
  type TabGlyphProps,
} from "@/components/tab-glyphs";
import { STROKE_WIDTH } from "@/components/glyph-recipe";
import {
  FindTimeGlyph,
  PointsGlyph,
  ServiceHoursGlyph,
} from "./card-glyphs";

/**
 * The composer's **+** on the phone (#3865): Photo, GIF and Title (#6415),
 * then Poll, Event, Find a time (#6335) and Task (#5772, Paul's cut on
 * 2026-11-20), in web's + menu order. Which form rows it offers, greys and
 * explains is `plusMenuModel` in `@repo/chat-core/plus-menu`, web's own rule,
 * so the two can't drift (Photo, GIF and Title are the host's):
 *
 * - a row the role can't use, or whose module the chapter turned off, is left
 *   out, and a line at the bottom says why;
 * - a row that can't work this second (offline, a photo or a reply staged) is
 *   greyed with the reason beside it. A poll queues like a message, so
 *   offline doesn't grey it.
 *
 * It always opens, even with Photo alone, so that line can show.
 *
 * A row's action runs once this sheet has finished closing, not on the tap:
 * presenting the photo library or another sheet while this one animates out
 * can leave the next one drawing nothing.
 */

export interface ComposerPlusSheetProps {
  model: PlusMenuModel;
  /**
   * Why Photo can't be used this second (offline), ahead of the model's own
   * reason (the tray is full); `null` when nothing stops it but the model.
   */
  photoDisabledReason: string | null;
  onPhoto: () => void;
  /**
   * Opens the GIF picker (#4631); omitted when the server has no GIF search
   * set up, which leaves the row out.
   */
  onGif?: () => void;
  /** Why GIF can't be used this second (offline, a reply staged). */
  gifDisabledReason?: string | null;
  /**
   * Makes the line being written a title, or plain again (#6415,
   * `toggleTitleLine` in `@/lib/chat/title-line`).
   */
  onTitle?: () => void;
  onOpenForm: (command: PlusMenuCommand) => void;
}

const ROW_GLYPH: Record<PlusMenuCommand, ComponentType<TabGlyphProps>> = {
  poll: PollGlyph,
  event: EventsGlyph,
  find_time: FindTimeGlyph,
  task: TasksGlyph,
  hours: ServiceHoursGlyph,
  points: PointsGlyph,
};

export const ComposerPlusSheet = forwardRef<
  BottomSheetModal,
  ComposerPlusSheetProps
>(function ComposerPlusSheet(
  {
    model,
    photoDisabledReason,
    onPhoto,
    onGif,
    gifDisabledReason,
    onTitle,
    onOpenForm,
  },
  ref,
) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const backgroundStyle = useSheetBackgroundStyle();
  const sheetTopInset = useSheetTopInset();
  const closeSheet = useSheetClose(ref);
  // The composer dismisses it on every blur and channel switch, up or not
  // (#5059): the ref it holds only reaches a sheet that is up.
  const { modalRef, onAnimate, markClosed } = useGuardedSheetRef(ref);
  // The chosen row's action, run on dismiss (see the header).
  const chosen = useRef<(() => void) | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const choose = useCallback(
    (run: () => void) => {
      chosen.current = run;
      closeSheet();
    },
    [closeSheet],
  );
  const dismissed = useCallback(() => {
    markClosed();
    setMoreOpen(false);
    const run = chosen.current;
    chosen.current = null;
    run?.();
  }, [markClosed]);

  const photoReason = photoDisabledReason ?? model.attachDisabledReason;
  const muted = tokens.color.text.mutedForeground;

  return (
    <BottomSheetModal
      ref={modalRef}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      topInset={sheetTopInset}
      enableDynamicSizing
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
      onAnimate={onAnimate}
      onDismiss={dismissed}
    >
      <SheetBackToClose onClose={closeSheet} />
      <BottomSheetView onAccessibilityEscape={closeSheet} style={styles.body}>
        <SheetHeader title="Add to the conversation" onCancel={closeSheet} />
        <PlusRow
          label="Photo"
          glyph={PhotoGlyph}
          reason={photoReason}
          onPress={() => choose(onPhoto)}
          muted={muted}
          styles={styles}
        />
        {onGif ? (
          <PlusRow
            label="GIF"
            glyph={GifRowGlyph}
            reason={gifDisabledReason ?? null}
            onPress={() => choose(onGif)}
            muted={muted}
            styles={styles}
          />
        ) : null}
        {onTitle ? (
          <PlusRow
            label="Title"
            glyph={TitleRowGlyph}
            reason={null}
            onPress={() => choose(onTitle)}
            muted={muted}
            styles={styles}
          />
        ) : null}
        {model.rows.map((row) => (
          <PlusRow
            key={row.command}
            label={row.label}
            glyph={ROW_GLYPH[row.command]}
            reason={row.disabledReason}
            onPress={() => choose(() => onOpenForm(row.command))}
            muted={muted}
            styles={styles}
          />
        ))}
        {model.moreRows.length > 0 ? (
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: moreOpen }}
              onPress={() => setMoreOpen((open) => !open)}
              style={({ pressed }) => [
                styles.row,
                pressed && styles.rowPressed,
              ]}
              testID="plus-more-chapter-actions"
            >
              <Text style={[styles.rowLabel, { color: muted }]}>
                {moreOpen ? "Hide chapter actions" : "More chapter actions"}
              </Text>
              <Text style={styles.rowReason}>{moreOpen ? "▲" : "▼"}</Text>
            </Pressable>
            {moreOpen
              ? model.moreRows.map((row) => (
                  <PlusRow
                    key={row.command}
                    label={row.label}
                    glyph={ROW_GLYPH[row.command]}
                    reason={row.disabledReason}
                    onPress={() => choose(() => onOpenForm(row.command))}
                    muted={muted}
                    styles={styles}
                  />
                ))
              : null}
          </View>
        ) : null}
        {model.footer.length > 0 ? (
          <View style={styles.footer}>
            {model.footer.map((line) => (
              <Text key={line} style={styles.footerLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </BottomSheetView>
    </BottomSheetModal>
  );
});

function PlusRow({
  label,
  glyph: Glyph,
  reason,
  onPress,
  muted,
  styles,
}: {
  label: string;
  glyph: ComponentType<TabGlyphProps>;
  /** Why it can't be used this second; greys the row and is read with it. */
  reason: string | null;
  onPress: () => void;
  muted: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const disabled = reason !== null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={reason ? `${label}, ${reason}` : label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        disabled ? styles.rowDisabled : null,
        pressed ? styles.rowPressed : null,
      ]}
    >
      <Glyph focused={false} accent={muted} muted={muted} size={20} />
      <Text style={styles.rowLabel}>{label}</Text>
      {reason ? <Text style={styles.rowReason}>{reason}</Text> : null}
    </Pressable>
  );
}

/**
 * GIF (#4631): "GIF" lettered in a rounded frame, as Discord and Slack label
 * it, since no pictogram reads as a GIF on its own. Text in the SVG, so it
 * scales and takes the row's stroke color like every other row glyph.
 */
function GifRowGlyph(props: TabGlyphProps) {
  const { stroke } = glyphPaint(props);
  return (
    <GlyphFrame size={props.size}>
      <Rect
        x={2.8}
        y={6}
        width={18.4}
        height={12}
        rx={3}
        fill="none"
        stroke={stroke}
        strokeWidth={STROKE_WIDTH}
      />
      <SvgText
        x={12}
        y={14.6}
        fontSize={7.4}
        fontWeight="700"
        fill={stroke}
        textAnchor="middle"
      >
        GIF
      </SvgText>
    </GlyphFrame>
  );
}

/** Title (#6415): an H, the heading mark web's Title row and Notion use. */
function TitleRowGlyph(props: TabGlyphProps) {
  const { stroke } = glyphPaint(props);
  return (
    <GlyphFrame size={props.size}>
      <Path
        d="M6 12h12M6 20V4M18 20V4"
        fill="none"
        stroke={stroke}
        strokeWidth={STROKE_WIDTH}
        strokeLinecap="round"
      />
    </GlyphFrame>
  );
}

function PollGlyph(props: TabGlyphProps) {
  return <TabGlyph name="polls" {...props} />;
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    body: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
    },
    row: {
      minHeight: tokens.touch.minimum,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
    },
    rowDisabled: {
      opacity: 0.4,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowLabel: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
      flex: 1,
    },
    rowReason: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    footer: {
      marginTop: tokens.spacing.sm,
      gap: tokens.spacing.xs,
    },
    footerLine: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
  });
}
