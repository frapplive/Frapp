import { StyleSheet, Text } from "react-native";
import type { HoursPayload } from "@repo/chat-core/cards";
import { formatBareDateMedium, formatMinutesExact } from "@repo/formatting";
import {
  canReadCardServiceEntry,
  readLiveServiceEntry,
  SERVICE_ENTRY_CARD_LABELS,
  useMyPermissions,
  useServiceEntry,
  type ServiceEntryStatus,
} from "@repo/hooks";
import { can } from "@repo/validation";
import { color, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { CardShell, CardType } from "../ui/message-card";
import { CardQuote } from "./card-quote";
import { MORE_CARD_WORDS } from "./card-words";
import type { RowKit } from "./row-kit";

/** Each review status's colour: never the chapter's (a status isn't a pick). */
const STATUS_STYLE: Record<ServiceEntryStatus, "ok" | "bad" | "warn"> = {
  APPROVED: "ok",
  REJECTED: "bad",
  PENDING: "warn",
};

/**
 * Service hours logged in a conversation (`kind: "hours"`, #3383), today's
 * phone card in the new look (R6Cards): who logged how long on which day,
 * and what for. A read-only record the server posts after the entry
 * commits; review happens on the service hours screen.
 *
 * The type line carries the entry's live review status, or nothing: the
 * message is a snapshot whose status is Pending forever, so the card reads
 * the entry back (`useServiceEntry`), only where the viewer may
 * (`canReadCardServiceEntry`, the rule today's cards share), and words it
 * as they do (`SERVICE_ENTRY_CARD_LABELS`).
 */
export function HoursCard({
  payload,
  kit,
}: {
  payload: HoursPayload;
  kit: RowKit;
}) {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const read = useServiceEntry(
    canReadCardServiceEntry({
      isOwner: !!kit.viewerId && kit.viewerId === payload.user_id,
      canApprove: can("service:approve", permissions),
      canViewMembers: can("members:view", permissions),
      permissionsKnown: Array.isArray(permissions),
    })
      ? payload.entry_id
      : "",
  );
  const live = readLiveServiceEntry(read.data);

  return (
    <CardShell>
      <CardType>
        {MORE_CARD_WORDS.hours}
        {live ? (
          <>
            {" · "}
            <Text
              testID="hours-status"
              style={styles[STATUS_STYLE[live.status]]}
            >
              {SERVICE_ENTRY_CARD_LABELS[live.status]}
            </Text>
          </>
        ) : null}
      </CardType>
      <Text style={styles.sentence}>
        {emojiText(payload.user_name, "body")}
        <Text style={styles.muted}> {MORE_CARD_WORDS.logged} </Text>
        {formatMinutesExact(payload.duration_minutes)}
        <Text style={styles.muted}> {MORE_CARD_WORDS.on} </Text>
        {formatBareDateMedium(payload.date)}
      </Text>
      {payload.description.trim() ? (
        <CardQuote text={payload.description} />
      ) : null}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  sentence: {
    ...text("body", "semibold"),
    color: color.text,
    marginTop: space[0.5],
  },
  muted: { ...text("body"), color: color.textMuted },
  ok: { color: color.ok },
  bad: { color: color.bad },
  warn: { color: color.warn },
});
