import { forwardRef, useCallback, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { BottomSheetModal, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import {
  buildFindTimeMessage,
  DEFAULT_FIND_TIME_CLOSE,
  DEFAULT_FIND_TIME_DURATION,
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  findTimeClosesAt,
  findTimeDraftErrors,
  nextFindTimeStart,
  type FindTimeCloseChoice,
  type FindTimePayload,
} from "@repo/chat-core/find-times";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";
import {
  useChapterBranding,
  type ChapterBranding,
} from "@/lib/chapter-branding";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetHeader,
  SheetPrimaryButton,
  SheetScrim,
  SHEET_STACK_BEHAVIOR,
  sheetFieldStyles,
  useSheetBackgroundStyle,
  useSheetClose,
  useGuardedSheetRef,
} from "@/components/sheet-scaffold";
import { FilterChips } from "@/components/filter-chips";
import { MoreOptionsRow } from "@/components/more-options-row";
import { IconButton } from "@/components/icon-button";
import { CloseGlyph } from "@/components/control-glyphs";
import { WhenRow } from "@/components/events/when-times";
import { successHaptic } from "@/lib/haptics";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";

/**
 * The New Find a time sheet (#6335), the phone's twin of web's Find a time
 * form: an officer proposes a few start times for one event, the chapter
 * answers Yes, If needed or No for each on the card (`find-time-card.tsx`),
 * and the officer schedules the time that works, as a Doodle or a Calendly
 * meeting poll runs. Opened from the composer's +, it posts the card into the
 * channel the thread is showing (`buildFindTimeMessage` in
 * `@repo/chat-core/find-times`).
 *
 * The form: a title, {@link FIND_TIME_OPTIONS_MIN} to
 * {@link FIND_TIME_OPTIONS_MAX} start times, each a day and a time in the
 * platform's own pickers (`WhenRow`, the New event sheet's), how long the
 * event runs, and optional details. **More options** holds when answers stop,
 * three days by default, as the New poll sheet holds when voting stops. A new
 * time starts the evening after the last one (`nextFindTimeStart`), so adding
 * a few walks through the week.
 *
 * Nothing is checked as the officer types: Post runs `findTimeDraftErrors`
 * and shows each line under its field, which then follows the draft until it
 * posts. Posting goes through the outbox as a poll does, so it queues
 * offline; the draft outlives a close, not a Cancel, and the host mounts one
 * sheet per channel (`spec/ui/mobile/patterns.md` § Bottom sheets).
 */

export interface NewFindTimeSheetProps {
  /** Queues the card; `useChatChannel`'s `sendFindTime`. */
  onPost: (card: {
    content: string;
    payload: FindTimePayload;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Injected so the times and the close are deterministic under test. */
  now?: () => Date;
}

interface DraftTime {
  /** The row's own key, so a removed row takes its pickers with it. */
  key: string;
  at: Date;
}

interface FindTimeSheetDraft {
  title: string;
  note: string;
  times: DraftTime[];
  durationMinutes: number;
  closes: FindTimeCloseChoice;
}

let timeKeySeq = 0;

/** A fresh draft: three times on three evenings from tomorrow. */
export function emptyFindTimeDraft(now: Date): FindTimeSheetDraft {
  const times: DraftTime[] = [];
  for (let i = 0; i < FIND_TIME_OPTIONS_MIN; i += 1) {
    times.push(nextDraftTime(times, now));
  }
  return {
    title: "",
    note: "",
    times,
    durationMinutes: DEFAULT_FIND_TIME_DURATION,
    closes: DEFAULT_FIND_TIME_CLOSE,
  };
}

function nextDraftTime(times: readonly DraftTime[], now: Date): DraftTime {
  timeKeySeq += 1;
  return {
    key: `time-${timeKeySeq}`,
    at: nextFindTimeStart(
      times.map((time) => time.at.toISOString()),
      now.getTime(),
    ),
  };
}

/** What More options says while it is folded: when answers stop. */
function closeSummary(choice: FindTimeCloseChoice): string {
  const found = FIND_TIME_CLOSE_CHOICES.find((each) => each.id === choice);
  if (!found || found.minutes === null) return "Answers don't close";
  return `Answers close in ${found.label}`;
}

/** The focused text field, or nothing. */
type Focus = "title" | "note" | null;

export const NewFindTimeSheet = forwardRef<
  BottomSheetModal,
  NewFindTimeSheetProps
>(function NewFindTimeSheet({ onPost, now }, ref) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand);
  const backgroundStyle = useSheetBackgroundStyle();
  const closeSheet = useSheetClose(ref);
  // Its host dismisses it on a blur or a channel switch, up or not (#5059).
  const { modalRef, onAnimate, markClosed, dismiss, visit, isSameVisit } =
    useGuardedSheetRef(ref);
  const clock = useCallback(() => (now ? now() : new Date()), [now]);

  const [draft, setDraft] = useState<FindTimeSheetDraft>(() =>
    emptyFindTimeDraft(clock()),
  );
  const [showMore, setShowMore] = useState(false);
  const [focused, setFocused] = useState<Focus>(null);
  // Set by the first Post: from then the lines follow the draft.
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  // Set the moment Post is pressed, before `posting` reaches a render, so a
  // second tap in the same batch can't queue the card twice.
  const sending = useRef(false);

  const at = clock();
  // Read against the clock each render, so a time that passes while the
  // sheet is up says so; nothing shows until the first Post.
  const shown = checked
    ? findTimeDraftErrors(
        {
          title: draft.title,
          note: draft.note,
          startsAt: draft.times.map((time) => time.at.toISOString()),
        },
        at.getTime(),
      )
    : {};

  const edit = useCallback(
    (next: (current: FindTimeSheetDraft) => FindTimeSheetDraft) => {
      if (sending.current) return;
      setDraft(next);
      setFailure(null);
    },
    [],
  );

  /** Cancel and a post that landed: the draft is given up. */
  const reset = useCallback(() => {
    setDraft(emptyFindTimeDraft(clock()));
    setShowMore(false);
    setFocused(null);
    setChecked(false);
    setFailure(null);
  }, [clock]);

  /** A swipe or scrim close keeps the draft for the next visit. */
  const closed = useCallback(() => {
    markClosed();
    setFocused(null);
    setFailure(null);
  }, [markClosed]);

  const cancel = useCallback(() => {
    if (sending.current) return;
    reset();
    dismiss();
  }, [reset, dismiss]);

  const post = useCallback(() => {
    if (sending.current) return;
    setChecked(true);
    const startsAt = draft.times.map((time) => time.at.toISOString());
    const current = clock();
    const problems = findTimeDraftErrors(
      { title: draft.title, note: draft.note, startsAt },
      current.getTime(),
    );
    if (Object.keys(problems).length > 0) return;
    Keyboard.dismiss();
    sending.current = true;
    setPosting(true);
    setFailure(null);
    const sentFrom = visit();
    const card = buildFindTimeMessage({
      title: draft.title,
      note: draft.note,
      durationMinutes: draft.durationMinutes,
      startsAt,
      closesAt: findTimeClosesAt(draft.closes, current.getTime()),
    });
    // `sendFindTime` never rejects, but the lock is released whatever
    // happens: a rejection would otherwise hold the sheet at "Posting…".
    void onPost(card)
      .catch((): { ok: false; error: string } => ({
        ok: false,
        error: "Couldn't post Find a time. Try again.",
      }))
      .then((result) => {
        sending.current = false;
        setPosting(false);
        if (result.ok) {
          successHaptic();
          // The card is in the thread, so the draft goes whichever visit is
          // on screen: keeping it would invite a second card.
          reset();
          if (isSameVisit(sentFrom)) dismiss();
          return;
        }
        if (isSameVisit(sentFrom)) setFailure(result.error);
      });
  }, [draft, clock, onPost, reset, dismiss, visit, isSameVisit]);

  const canAdd = draft.times.length < FIND_TIME_OPTIONS_MAX;
  const canRemove = draft.times.length > FIND_TIME_OPTIONS_MIN;

  return (
    <BottomSheetModal
      ref={modalRef}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      enableDynamicSizing
      keyboardBehavior="interactive"
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
      onAnimate={onAnimate}
      onDismiss={closed}
    >
      <SheetBackToClose onClose={closeSheet} />
      <BottomSheetScrollView
        onAccessibilityEscape={closeSheet}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <SheetHeader
          title="Find a time"
          onCancel={cancel}
          cancelDisabled={posting}
        />

        <View
          style={[styles.ring, focused === "title" ? styles.ringActive : null]}
        >
          <BottomSheetTextInput
            value={draft.title}
            onChangeText={(title) => edit((current) => ({ ...current, title }))}
            onFocus={() => setFocused("title")}
            onBlur={() => setFocused(null)}
            editable={!posting}
            placeholder="Chapter meeting"
            placeholderTextColor={tokens.color.text.muted}
            accessibilityLabel="Title"
            maxLength={FIND_TIME_TITLE_MAX_LENGTH}
            style={[
              styles.field,
              focused === "title" ? styles.fieldFocused : null,
            ]}
          />
        </View>
        {shown.title ? <ErrorLine text={shown.title} styles={styles} /> : null}

        <Text style={styles.groupLabel}>Times</Text>
        {draft.times.map((time, index) => {
          const name = `Time ${index + 1}`;
          const problem = shown.time?.[index];
          return (
            <View key={time.key}>
              <View style={styles.timeRow}>
                <View style={styles.timeField}>
                  <WhenRow
                    label={name}
                    value={time.at}
                    now={at}
                    minimumDate={at}
                    disabled={posting}
                    onChange={(next) =>
                      edit((current) => ({
                        ...current,
                        times: current.times.map((each) =>
                          each.key === time.key ? { ...each, at: next } : each,
                        ),
                      }))
                    }
                  />
                </View>
                {/* A slot keeps its width either way, so the pickers line up
                    down the list; Remove shows only above the minimum. */}
                <View style={styles.timeControl}>
                  {canRemove ? (
                    <IconButton
                      label={`Remove ${name.toLowerCase()}`}
                      onPress={() =>
                        edit((current) => ({
                          ...current,
                          times: current.times.filter(
                            (each) => each.key !== time.key,
                          ),
                        }))
                      }
                      disabled={posting}
                    >
                      <CloseGlyph color={tokens.color.text.mutedForeground} />
                    </IconButton>
                  ) : null}
                </View>
              </View>
              {problem ? <ErrorLine text={problem} styles={styles} /> : null}
            </View>
          );
        })}
        {canAdd ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add time"
            accessibilityState={{ disabled: posting }}
            disabled={posting}
            onPress={() =>
              edit((current) => ({
                ...current,
                times: [
                  ...current.times,
                  nextDraftTime(current.times, clock()),
                ],
              }))
            }
            style={styles.addRow}
          >
            <Text style={styles.addLabel}>+ Add time</Text>
          </Pressable>
        ) : (
          <Text style={styles.caption}>
            Find a time can offer up to {FIND_TIME_OPTIONS_MAX} times.
          </Text>
        )}
        {shown.times ? <ErrorLine text={shown.times} styles={styles} /> : null}

        <Text style={styles.groupLabel}>Length</Text>
        <FilterChips
          chips={FIND_TIME_DURATION_CHOICES.map((choice) => ({
            value: String(choice.minutes),
            label: choice.label,
          }))}
          selected={String(draft.durationMinutes)}
          onSelect={(value) => {
            if (posting || value === null) return;
            edit((current) => ({
              ...current,
              durationMinutes: Number(value),
            }));
          }}
          accessibilityLabel="Length"
        />

        <View
          style={[styles.ring, focused === "note" ? styles.ringActive : null]}
        >
          <BottomSheetTextInput
            value={draft.note}
            onChangeText={(note) => edit((current) => ({ ...current, note }))}
            onFocus={() => setFocused("note")}
            onBlur={() => setFocused(null)}
            editable={!posting}
            placeholder="Details (optional)"
            placeholderTextColor={tokens.color.text.muted}
            accessibilityLabel="Details"
            maxLength={FIND_TIME_NOTE_MAX_LENGTH}
            multiline
            style={[
              styles.field,
              styles.fieldMultiline,
              focused === "note" ? styles.fieldFocused : null,
            ]}
          />
        </View>
        {shown.note ? <ErrorLine text={shown.note} styles={styles} /> : null}

        <MoreOptionsRow
          open={showMore}
          summary={closeSummary(draft.closes)}
          onToggle={() => {
            Keyboard.dismiss();
            setShowMore((open) => !open);
          }}
        />

        {showMore ? (
          <View style={styles.more}>
            <Text style={styles.groupLabel}>Answers close in</Text>
            <FilterChips
              chips={FIND_TIME_CLOSE_CHOICES.map((choice) => ({
                value: choice.id,
                label: choice.label,
              }))}
              selected={draft.closes}
              onSelect={(value) => {
                if (posting || value === null) return;
                edit((current) => ({
                  ...current,
                  closes: value as FindTimeCloseChoice,
                }));
              }}
              accessibilityLabel="Answers close in"
            />
          </View>
        ) : null}

        {failure ? <ErrorLine text={failure} styles={styles} /> : null}

        <SheetPrimaryButton
          label={posting ? "Posting…" : "Post Find a time"}
          onPress={post}
          disabled={posting}
          busy={posting}
          accent={brand.accent}
          onAccent={tokens.color.gold.onHouse}
        />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

function ErrorLine({
  text,
  styles,
}: {
  text: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.error}>
      {text}
    </Text>
  );
}

function createStyles(tokens: SignetTokens, brand: ChapterBranding) {
  const fieldStyles = sheetFieldStyles(tokens, brand.accent);
  return StyleSheet.create({
    body: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
      gap: tokens.spacing.sm,
    },
    ring: fieldStyles.ring,
    ringActive: fieldStyles.ringActive,
    field: fieldStyles.field,
    fieldMultiline: fieldStyles.fieldMultilineText,
    fieldFocused: fieldStyles.fieldFocused,
    groupLabel: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.mutedForeground,
      marginTop: tokens.spacing.xs,
    },
    timeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    timeField: {
      flex: 1,
    },
    // A 44pt slot, as the poll sheet's option controls: `IconButton`'s 20pt
    // box plus its 12pt slop on each side fills it exactly.
    timeControl: {
      width: tokens.touch.minimum,
      alignItems: "center",
    },
    addRow: {
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
    },
    addLabel: {
      ...typeRole(tokens.typography.role.label),
      color: brand.accent,
    },
    more: {
      gap: tokens.spacing.sm,
    },
    caption: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    error: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
    },
  });
}
