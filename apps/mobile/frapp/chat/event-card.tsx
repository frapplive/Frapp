import { StyleSheet, Text, View } from "react-native";
import { statusOf } from "@repo/api-sdk";
import {
  eventCardFacts,
  eventCardType,
  liveEventCard,
  type LiveEventFields,
} from "@repo/chat-core/card-lines";
import type { EventPayload } from "@repo/chat-core/cards";
import {
  checkedInUserIds,
  eventCardRequiresViewer,
  useAttendance,
  useEvent,
  useEventTypes,
  useMemberDisplayNames,
  useMyPermissions,
  useNow,
  useRequiredOfViewer,
} from "@repo/hooks";
import {
  ATTENDANCE_READ_PERMISSIONS,
  canAny,
  CHAT_CARD_WORDS,
  eventTypeColorKeyOrNull,
  recordMentionToken,
} from "@repo/validation";
import { color, radius, space, text } from "../theme";
import { Face } from "../ui/face";
import {
  CardLine,
  CardLink,
  CardShell,
  CardTitle,
  CardType,
} from "../ui/message-card";
import type { RowKit } from "./row-kit";
import { openBodyLink } from "./open-link";
import { usePointWords } from "@repo/hooks/use-point-words";

/** Faces of who checked in, before the count says the rest. */
const FACES_SHOWN = 3;

/**
 * An event posted in a conversation (R6Cards), web's `EventCard` on the
 * phone: its type and colour, its name, when and where and its points, who
 * checked in, and Open event. The same reads and the same words as web's.
 *
 * Drawn from the event as it is now where it has been read, else from the
 * snapshot the card was posted with. Who checked in is the roster, which
 * only `events:update` and `events:view_attendance` may read. Checking in,
 * and Can't make it, are on the event's page, as on web: Open event pushes
 * the event's screen (`openBodyLink`, as `RecordPill` opens an event, #7005).
 *
 * An event the API answers 404 for says it isn't available, with no page to
 * open: deleted since, or aimed at roles the viewer isn't in, which the API
 * 404s too, so the card never calls it deleted.
 */
export function EventCard({
  payload,
  kit,
}: {
  payload: EventPayload;
  kit: RowKit;
}) {
  const words = usePointWords();
  const now = useNow();
  const requiredOf = useRequiredOfViewer();
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const live = useEvent(payload.event_id);
  const gone = statusOf(live.error) === 404;
  const current = live.data as
    (LiveEventFields & { event_type_id?: string | null }) | undefined;
  const typeId = current?.event_type_id ?? null;
  const types = useEventTypes({ enabled: !!typeId });
  const type = typeId
    ? (types.data ?? []).find((entry) => entry.id === typeId)
    : undefined;
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const seesRoster = canAny(ATTENDANCE_READ_PERMISSIONS, permissions);
  const roster = useAttendance(seesRoster && !gone ? payload.event_id : "");
  const there = checkedInUserIds(roster.data);
  const event = liveEventCard(payload, gone ? null : current);
  const facts = eventCardFacts(event, new Date(now), words);

  return (
    <CardShell stripe={eventTypeColorKeyOrNull(type?.color_key) ?? "plain"}>
      <CardType>
        {eventCardType(type?.name, {
          tentative: !!event.is_tentative,
          required: eventCardRequiresViewer(payload, requiredOf),
        })}
      </CardType>
      <CardTitle text={event.name} />
      {facts ? <CardLine>{facts}</CardLine> : null}
      {gone ? (
        <CardLine style={styles.foot}>
          {CHAT_CARD_WORDS.eventUnavailable}
        </CardLine>
      ) : (
        <View style={[styles.foot, styles.footRow]}>
          {there && there.length > 0 ? (
            <View
              style={styles.faces}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {there.slice(0, FACES_SHOWN).map((userId, index) => (
                <View
                  key={userId}
                  style={[styles.faceRing, index > 0 && styles.faceTucked]}
                >
                  <Face
                    name={kit.nameOf(userId)}
                    src={avatarFor(userId)}
                    tint={avatarTintFor(userId)}
                    size="small"
                  />
                </View>
              ))}
            </View>
          ) : null}
          <Text style={styles.count}>
            {there ? CHAT_CARD_WORDS.checkedIn(there.length) : null}
          </Text>
          <CardLink
            label={CHAT_CARD_WORDS.openEvent}
            onPress={() =>
              openBodyLink(recordMentionToken("event", payload.event_id))
            }
          />
        </View>
      )}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  foot: { marginTop: space[2.5] },
  footRow: { flexDirection: "row", alignItems: "center", gap: space[3.5] },
  faces: { flexDirection: "row" },
  // Each face ringed in the card's own fill, overlapping the one before.
  faceRing: {
    borderRadius: radius.full,
    borderWidth: space[0.5],
    borderColor: color.raised,
  },
  faceTucked: { marginLeft: -space[1.5] },
  count: { ...text("meta"), color: color.textMuted, flex: 1, minWidth: 0 },
});
