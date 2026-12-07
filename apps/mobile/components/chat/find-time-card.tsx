import { useEffect, useMemo, useRef, useState } from "react";
import type { EventCardTrack } from "@repo/chat-core/dispatch";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  CLOSE_FIND_TIME_LABEL,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  SCHEDULE_FIND_TIME_LABEL,
  VIEW_SCHEDULED_EVENT_LABEL,
  canAnswerFindTime,
  canScheduleFindTime,
  castAvailability,
  findTimeCountsLine,
  findTimeEventDraft,
  findTimeEyebrow,
  findTimeFooter,
  findTimeLeadLine,
  findTimeNamesLine,
  findTimeOptionLabel,
  findTimeAnswerSpoken,
  findTimeZoneLine,
  readFindTimePayload,
  scheduledFindTimeOption,
  tallyFindTime,
  type FindTimeAnswer,
  type FindTimeOption,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import { canCloseCard } from "@repo/chat-core/card-closing";
import {
  actorLabel,
  useMyPermissions,
  useNow,
  type NameResolver,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import {
  useChapterBranding,
  type ChapterBranding,
} from "@/lib/chapter-branding";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { selectionHaptic } from "@/lib/haptics";
import {
  NewEventSheet,
  useCanCreateEvents,
  type EventCreatedOutcome,
} from "@/components/events/new-event-sheet";
import { emptyEventDraft, type NewEventDraft } from "@/lib/events/create-event";
import {
  CardEyebrow,
  CardTitle,
  ChatCardShell,
  type ChatCardFrameProps,
} from "./chat-card";

/**
 * A Find a time card (`kind: "find_time"`, #6335), the phone's twin of web's
 * Find a time renderer: an officer proposes a few start times for one event
 * and every member answers **Yes**, **If needed** or **No** for each, as a
 * Doodle or a Calendly meeting poll asks, with who answered what named under
 * each time (who's free is the point). Reading, counting, the words and the
 * answers a tap sends are `@repo/chat-core/find-times`, so the two cards
 * can't disagree.
 *
 * Each time is a row drawn as a poll option is (`poll-card.tsx`): its label
 * in the viewer's own time zone, its counts, then the three answers side by
 * side, the viewer's own filled with the chapter accent, as their poll vote
 * is. A second tap on the held answer takes it back. A tap goes through the
 * same card-action path a sign-up claim does (`action_type: "availability"`,
 * the viewer's whole map each time, `castAvailability`).
 *
 * Close is the organizer's (its creator, or a `channels:manage` holder),
 * asked first by the host (`confirmCloseCard`). **Schedule** on a time is
 * theirs too when their role can make events (`canScheduleFindTime`): it
 * opens the New event sheet filled in from the card (`findTimeEventDraft`),
 * and once the event is made the host links it (`onSchedule`, chat-core's
 * `scheduleFindTime`), which marks the card Scheduled and closes it. A
 * scheduled card then offers **View event**.
 */
export interface FindTimeCardProps extends ChatCardFrameProps {
  /** The row's roster lookup, for the names under each time. */
  nameFor: NameResolver;
  onAnswer: (
    messageId: string,
    actionType: string,
    payload: Record<string, unknown>,
  ) => void;
  /** Close early; the caller confirms first (`confirmCloseCard`). */
  onCloseFindTime?: (messageId: string) => void;
  /**
   * Links the event made from Schedule to the card's time; rejects with a
   * member-facing message. Absent, Schedule isn't offered.
   */
  onSchedule?: (
    messageId: string,
    optionId: string,
    eventId: string,
  ) => Promise<void>;
  /**
   * The channel's event-card tracker: with it, the scheduled event posts its
   * card in this channel, as an event made from the + does.
   */
  trackEventCard?: ((name: string) => EventCardTrack) | null;
}

/** The New event sheet a Schedule tap opens, one per tap (`key`). */
interface Scheduling {
  key: number;
  optionId: string;
  template: NewEventDraft;
}

const LINK_FAILED_TITLE = "Couldn't link the event";

export function FindTimeCard(props: FindTimeCardProps) {
  const {
    message,
    viewerId,
    isConfirmed,
    takesAnswers = true,
    nameFor,
    onAnswer,
    onCloseFindTime,
    onSchedule,
    trackEventCard,
    onOpenActions,
  } = props;
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand);
  const router = useRouter();
  const payload = useMemo(() => readFindTimePayload(message), [message]);
  const tally = useMemo(
    () => (payload ? tallyFindTime(message, payload, viewerId) : null),
    [message, payload, viewerId],
  );
  // The last tap, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const now = useNow();
  const canManageChannels = can(
    "channels:manage",
    useMyPermissions().data?.permissions,
  );
  const canCreateEvents = useCanCreateEvents();
  const eventRef = useRef<BottomSheetModal>(null);
  const [scheduling, setScheduling] = useState<Scheduling | null>(null);
  // The event posts its card in this channel, as one made from the + does.
  const eventChat = useMemo(
    () =>
      trackEventCard
        ? { channelId: message.channel_id, trackCard: trackEventCard }
        : undefined,
    [trackEventCard, message.channel_id],
  );
  useEffect(() => {
    if (scheduling) eventRef.current?.present();
  }, [scheduling]);

  if (!payload || !tally) {
    return (
      <ChatCardShell
        {...props}
        header={
          <Text style={styles.muted}>
            Malformed Find a time · {message.content}
          </Text>
        }
      />
    );
  }

  const canAnswer =
    isConfirmed &&
    !!viewerId &&
    takesAnswers &&
    canAnswerFindTime(message, payload, now);
  const showClose =
    !!onCloseFindTime &&
    takesAnswers &&
    canCloseCard(message, payload, viewerId, now, canManageChannels);
  // Schedule links the event through a Close-level write, which an archived
  // conversation refuses after the event is made (#5388).
  const showSchedule =
    !!onSchedule &&
    takesAnswers &&
    canScheduleFindTime(
      message,
      payload,
      viewerId,
      canManageChannels,
      canCreateEvents,
    );
  const scheduled = scheduledFindTimeOption(payload);
  const lead = findTimeLeadLine(payload, tally);
  const nameOf = (userId: string) => actorLabel(userId, nameFor) ?? "A member";

  const answer = (optionId: string, value: FindTimeAnswer) => {
    if (!canAnswer) return;
    selectionHaptic();
    onAnswer(
      message.id,
      FIND_TIME_ACTION_TYPE,
      castAvailability(tally, pending, optionId, value),
    );
  };

  const schedule = (option: FindTimeOption) => {
    const draft = findTimeEventDraft(payload, option);
    setScheduling((previous) => ({
      key: (previous?.key ?? 0) + 1,
      optionId: option.id,
      template: {
        ...emptyEventDraft(),
        name: draft.name,
        description: draft.description,
        start: new Date(draft.startsAt),
        end: new Date(draft.endsAt),
      },
    }));
  };

  const linkMade = (optionId: string, outcome: EventCreatedOutcome) => {
    if (!onSchedule) return;
    if (!outcome.id) {
      // Made, but the answer that carried its id was lost: the card can't
      // point at it, so say where it is.
      Alert.alert(
        LINK_FAILED_TITLE,
        `${outcome.name} is on the calendar, but Find a time couldn't link to it.`,
      );
      return;
    }
    onSchedule(message.id, optionId, outcome.id).catch((error: unknown) => {
      Alert.alert(
        LINK_FAILED_TITLE,
        error instanceof Error && error.message
          ? error.message
          : "Try again in a moment.",
      );
    });
  };

  const openEvent = () => {
    if (!payload.event_id) return;
    router.push({
      pathname: "/event-details",
      params: { id: payload.event_id },
    });
  };

  return (
    <ChatCardShell
      {...props}
      header={
        <>
          <CardEyebrow label={findTimeEyebrow(payload, now)} />
          <CardTitle>{payload.title}</CardTitle>
          {payload.note ? (
            <Text style={styles.note}>{payload.note}</Text>
          ) : null}
          {lead ? <Text style={styles.lead}>{lead}</Text> : null}
          <Text style={styles.zone}>{findTimeZoneLine(now)}</Text>
        </>
      }
    >
      <View style={styles.options}>
        {payload.options.map((option) => {
          const label = findTimeOptionLabel(option, payload, now);
          const counts = tally.byOption[option.id];
          const mine = tally.mine[option.id];
          const isScheduled = scheduled?.id === option.id;
          return (
            <View
              key={option.id}
              style={[
                styles.option,
                isScheduled ? { borderColor: brand.accentBorder } : null,
              ]}
            >
              <Text style={styles.optionLabel}>{label}</Text>
              <View style={styles.metaRow}>
                <Text style={styles.counts}>
                  {`${isScheduled ? "Scheduled · " : ""}${findTimeCountsLine(counts)}`}
                </Text>
                {showSchedule ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${SCHEDULE_FIND_TIME_LABEL} ${label}`}
                    accessibilityHint="Opens New event filled in with this time."
                    hitSlop={12}
                    onPress={() => schedule(option)}
                    style={({ pressed }) => [
                      styles.scheduleButton,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text style={styles.linkText}>
                      {SCHEDULE_FIND_TIME_LABEL}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.answers}>
                {FIND_TIME_ANSWERS.map((value) => {
                  const held = mine === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityLabel={findTimeAnswerSpoken(
                        value,
                        label,
                        held,
                      )}
                      accessibilityState={{
                        selected: held,
                        disabled: !canAnswer,
                      }}
                      disabled={!canAnswer}
                      onPress={() => answer(option.id, value)}
                      // A time is most of the card, as a poll option is: a
                      // long press opens the card's actions, never an answer.
                      onLongPress={onOpenActions}
                      style={({ pressed }) => [
                        styles.answer,
                        held ? { backgroundColor: brand.accentPrimary } : null,
                        // A closed card keeps the viewer's own answer
                        // legible, as a sign-up keeps a held slot.
                        !canAnswer && !held ? styles.answersOff : null,
                        pressed && canAnswer ? styles.pressed : null,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.answerLabel,
                          held
                            ? {
                                color: brand.accentOnPrimary,
                              }
                            : null,
                        ]}
                      >
                        {FIND_TIME_ANSWER_LABELS[value]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {FIND_TIME_ANSWERS.map((value) => {
                const who = counts?.[value] ?? [];
                if (who.length === 0) return null;
                return (
                  <Text key={value} style={styles.names} numberOfLines={2}>
                    <Text style={styles.namesLead}>
                      {FIND_TIME_ANSWER_LABELS[value]}:{" "}
                    </Text>
                    {findTimeNamesLine(who, viewerId, nameOf)}
                  </Text>
                );
              })}
            </View>
          );
        })}
      </View>
      <Text style={styles.footer}>{findTimeFooter(payload, tally, now)}</Text>
      {scheduled || showClose ? (
        <View style={styles.links}>
          {scheduled && payload.event_id ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={VIEW_SCHEDULED_EVENT_LABEL}
              hitSlop={12}
              onPress={openEvent}
              style={({ pressed }) => [
                styles.linkButton,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text style={styles.linkText}>{VIEW_SCHEDULED_EVENT_LABEL}</Text>
            </Pressable>
          ) : null}
          {showClose ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={CLOSE_FIND_TIME_LABEL}
              accessibilityHint="Stops answers. You can still schedule a time."
              hitSlop={12}
              onPress={() => onCloseFindTime?.(message.id)}
              style={({ pressed }) => [
                styles.linkButton,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text style={styles.linkText}>{CLOSE_FIND_TIME_LABEL}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {scheduling ? (
        // Mounted until the next Schedule, not unmounted on close: a create
        // still in flight when the sheet is swiped away still links.
        <NewEventSheet
          key={scheduling.key}
          ref={eventRef}
          now={new Date(now)}
          template={scheduling.template}
          chat={eventChat}
          onCreated={(outcome) => linkMade(scheduling.optionId, outcome)}
        />
      ) : null}
    </ChatCardShell>
  );
}

function createStyles(tokens: SignetTokens, brand: ChapterBranding) {
  const caption = {
    ...typeRole(tokens.typography.role.caption),
    color: tokens.color.text.mutedForeground,
  };
  return StyleSheet.create({
    muted: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
    },
    note: {
      ...caption,
      marginTop: tokens.spacing.xs,
    },
    lead: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.foreground,
      marginTop: tokens.spacing.xs,
    },
    zone: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      marginTop: tokens.spacing.xs - 2,
    },
    options: {
      marginTop: tokens.spacing.sm + 1,
      gap: tokens.spacing.sm - 2,
    },
    // The poll card's option surface (`poll-card.tsx`), holding the time, its
    // counts, the three answers and who gave each.
    option: {
      paddingVertical: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.md - 2,
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: tokens.color.surface.popover,
      gap: tokens.spacing.xs,
    },
    optionLabel: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: tokens.spacing.sm,
    },
    counts: {
      ...caption,
      flexShrink: 1,
      fontVariant: ["tabular-nums"],
    },
    // `Segmented`'s track (`components/segmented.tsx`), at the touch floor:
    // an answer is a tap a member makes on every time, so the track with its
    // padding and edge is 44pt tall.
    answers: {
      flexDirection: "row",
      gap: 2,
      padding: 2,
      marginTop: tokens.spacing.xs - 2,
      borderRadius: tokens.radius.chip,
      backgroundColor: tokens.color.surface.surface1,
      borderWidth: 1,
      borderColor: tokens.color.border.control,
    },
    answersOff: {
      opacity: 0.55,
    },
    answer: {
      flex: 1,
      minHeight: tokens.touch.minimum - 6,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.xs,
      borderRadius: tokens.radius.chip,
    },
    answerLabel: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.foreground,
    },
    names: {
      ...caption,
      paddingHorizontal: tokens.spacing.xs,
    },
    namesLead: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.mutedForeground,
    },
    footer: {
      ...caption,
      marginTop: tokens.spacing.sm + 1,
    },
    links: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: tokens.spacing.lg,
    },
    linkButton: {
      alignSelf: "flex-start",
      marginTop: tokens.spacing.xs,
      paddingVertical: tokens.spacing.xs,
    },
    scheduleButton: {
      paddingVertical: tokens.spacing.xs - 2,
    },
    linkText: {
      ...typeRole(tokens.typography.role.caption),
      color: brand.accent,
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
