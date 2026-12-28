import { useRouter } from "expo-router";
import { useRushSignupsCard } from "@repo/hooks/rush-signups-card";
import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import type { RushSignupsCardPayload } from "@repo/validation";
import {
  CardFoot,
  CardHead,
  CardPart,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { prospectPath } from "../shell/places";
import { Button } from "@repo/ui/phone/button";
import { Face } from "@repo/ui/phone/face";
import { Row } from "@repo/ui/phone/row";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { errorToast } from "@repo/ui/phone/toast";
import { useChapterModules, usePaidWriteHold } from "./chapter-modules";
import { useShowFromTop } from "./show-from-top";

/**
 * The day's sign-ups in the recruitment channel (#5985,
 * `spec/behavior/ifc-recruitment.md` § What a submission does, 5), web's
 * card on the phone: one a day, a row for each prospect with their class and
 * who referred them, which opens them, and at its end who has them or a way
 * for the viewer to claim them.
 *
 * The message holds only the day. Who is on it, and what a row offers, is
 * the viewer's own recruitment read (`useRushSignupsCard`, web's too), so a
 * viewer who can't see prospects gets the title alone.
 */
export function RushSignupsCard({
  messageId,
  payload,
  onHold,
}: {
  messageId: string;
  payload: RushSignupsCardPayload;
  /** Press and hold on the message, which the card's rows cover. */
  onHold?: () => void;
}) {
  const router = useRouter();
  const showFromTop = useShowFromTop();
  const modules = useChapterModules();
  const { hold, loading } = usePaidWriteHold();
  const card = useRushSignupsCard(payload, {
    recruitmentOff: modules.status === "ready" && !modules.isEnabled("rush"),
    onRefused: (line) =>
      errorToast({ line, track: "rush-signups-card: claim refused" }),
  });
  const more = card.state === "ready" ? card.more : null;
  const toggleMore = () => {
    if (!more) return;
    if (!more.open) showFromTop(messageId);
    more.toggle();
  };

  return (
    <ChatCard flush>
      <CardHead
        symbol="qrCode"
        title={card.title}
        count={card.state === "ready" ? card.count : null}
      />
      {card.state === "loading" ? (
        <CardPart rows>
          <Skeleton label={card.title}>
            <SkeletonRow lead="none" />
          </Skeleton>
        </CardPart>
      ) : null}
      {card.state === "failed" ? (
        <CardPart>
          <CardFoot
            over={null}
            end={
              <Button
                size="small"
                label={WORDS.tryAgain}
                pending={card.retrying}
                onPress={card.retry}
              />
            }
          >
            {WORDS.cardFailed}
          </CardFoot>
        </CardPart>
      ) : null}
      {card.state === "ready"
        ? card.rows.map((row) => (
            <CardPart key={row.id} rows>
              <Row
                title={row.name}
                meta={row.line}
                wrap
                track="rush-signups-card: prospect"
                onOpen={() => router.push(prospectPath(row.id))}
                onHold={onHold}
                trailing={
                  row.duplicate || row.owner || row.claim ? (
                    <>
                      {row.duplicate ? (
                        <StatusSymbol status="duplicate" />
                      ) : null}
                      {row.owner ? (
                        <Face
                          name={row.owner.name}
                          src={row.owner.src}
                          tint={row.owner.tint}
                        />
                      ) : row.claim ? (
                        <Button
                          size="small"
                          label={WORDS.claim}
                          says={WORDS.claimFor(row.name)}
                          track="rush-signups-card: claim"
                          unmet={hold}
                          pending={loading}
                          onPress={row.claim}
                        />
                      ) : null}
                    </>
                  ) : null
                }
              />
            </CardPart>
          ))
        : null}
      {more ? (
        <CardPart>
          <LinkButton
            track="rush-signups-card: show all"
            label={more.label}
            onPress={toggleMore}
          />
        </CardPart>
      ) : null}
    </ChatCard>
  );
}
