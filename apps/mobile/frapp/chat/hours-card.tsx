import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { HoursPayload } from "@repo/chat-core/cards";
import { formatBareDateMedium, formatMinutesExact } from "@repo/formatting";
import {
  SERVICE_ENTRY_CARD_LABELS,
  usePermissionList,
  type ServiceEntryStatus,
} from "@repo/hooks";
import {
  cardOffersReview,
  SERVICE_REVIEW_WORDS,
} from "@repo/hooks/points-tools";
import { asRoute } from "@/lib/href";
import { settingsPageRoute } from "../shell/places";
import { LinkButton } from "../ui/section-header";
import { useCardServiceEntry } from "@repo/hooks/card-service-entry";
import { MORE_CARD_WORDS } from "@repo/validation";
import { color, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { CardShell, CardType } from "../ui/message-card";
import { CardQuote } from "./card-quote";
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
 * and what for. A record the server posts after the entry commits; an
 * approver's card for an entry still waiting carries Review, which opens
 * Settings › Points and hours › Waiting for review (#7897), as web's.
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
  const live = useCardServiceEntry(
    payload.entry_id,
    payload.user_id,
    kit.viewerId,
  );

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
      {live?.status === "PENDING" && payload.user_id !== kit.viewerId ? (
        <ReviewLink loggedBy={payload.user_id} viewerId={kit.viewerId} />
      ) : null}
    </CardShell>
  );
}

/** Review, for an approver: mounted only on a pending entry of someone else's. */
function ReviewLink({
  loggedBy,
  viewerId,
}: {
  loggedBy: string;
  viewerId: string | null;
}) {
  const router = useRouter();
  const permissions = usePermissionList();
  if (!cardOffersReview("PENDING", loggedBy, viewerId, permissions)) {
    return null;
  }
  return (
    <View style={styles.review}>
      <LinkButton
        label={SERVICE_REVIEW_WORDS.review}
        onPress={() =>
          router.push(
            asRoute(
              settingsPageRoute(
                { id: "points-and-hours" },
                { tab: "service", view: "service-review" },
              ),
            ),
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  review: { marginTop: space[2], alignSelf: "flex-start" },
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
