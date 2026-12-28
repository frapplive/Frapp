import { Fragment } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useRushSignupsCard } from "@repo/hooks/rush-signups-card";
import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import type { RushSignupsCardPayload } from "@repo/validation";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { prospectPath } from "../shell/places";
import { color, size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Face } from "@repo/ui/phone/face";
import { CardLine, CardTitle } from "../ui/message-card";
import { Row } from "@repo/ui/phone/row";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { Symbol } from "@repo/ui/phone/symbol";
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
      <View style={styles.head}>
        <Symbol name="qrCode" tint={color.textMuted} />
        <CardTitle text={card.title} />
        {card.state === "ready" ? <CardLine>{card.count}</CardLine> : null}
      </View>
      {card.state === "loading" ? (
        <>
          <View style={styles.rule} />
          <Skeleton label={card.title}>
            <SkeletonRow lead="none" />
          </Skeleton>
        </>
      ) : null}
      {card.state === "failed" ? (
        <>
          <View style={styles.rule} />
          <View style={[styles.foot, styles.failed]}>
            <CardLine style={styles.words}>{WORDS.cardFailed}</CardLine>
            <Button
              size="small"
              label={WORDS.tryAgain}
              pending={card.retrying}
              onPress={card.retry}
            />
          </View>
        </>
      ) : null}
      {card.state === "ready"
        ? card.rows.map((row) => (
            <Fragment key={row.id}>
              <View style={styles.rule} />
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
            </Fragment>
          ))
        : null}
      {more ? (
        <>
          <View style={styles.rule} />
          <View style={styles.foot}>
            <LinkButton
              track="rush-signups-card: show all"
              label={more.label}
              onPress={toggleMore}
            />
          </View>
        </>
      ) : null}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  foot: { paddingHorizontal: size.controlInset, paddingVertical: space[2.5] },
  failed: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  words: { flex: 1, minWidth: 0 },
});
