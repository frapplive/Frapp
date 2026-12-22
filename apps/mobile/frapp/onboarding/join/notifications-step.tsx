import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  houseCountsFrom,
  useCurrentChapter,
  useHouse,
  useUpdateOnboarding,
} from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { usePushPrimer } from "@/lib/notifications/use-push-primer";
import { color, radius, size, space, text, timing } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { House } from "../house";
import { StepFrame } from "./step-frame";

/**
 * Notifications, on the phone only (the "Jordan joining" lane of `O-Paths`,
 * 4): "<Chapter>, on your lock screen", the house, three of what arrives,
 * and Turn on notifications or Not now. The ask is today's
 * (`usePushPrimer`): Turn on shows the OS prompt, or opens the phone's
 * settings when no prompt can appear; Not now is remembered, and chat's
 * reminder may ask again later.
 *
 * It is the phone's last question, so leaving it marks onboarding done
 * (`finishes`, #5815), whichever answer was given. A phone that can't push,
 * or already does, isn't asked: the step passes by itself, and still
 * finishes onboarding.
 */
export function NotificationsStep({
  step,
  of,
  finishes,
  onDone,
}: {
  step: number;
  of: number;
  finishes: boolean;
  onDone: () => void;
}) {
  const primer = usePushPrimer();
  const updateOnboarding = useUpdateOnboarding();
  const chapter = useCurrentChapter();
  const house = useHouse();
  const { width } = useWindowDimensions();
  const [waitedOut, setWaitedOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedOut(true), timing.pushAskWait);
    return () => clearTimeout(timer);
  }, []);

  const known = primer.ready || waitedOut;
  const asks = primer.showPrimer || (waitedOut && !primer.ready);

  async function leave() {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    if (finishes) {
      try {
        await updateOnboarding.mutateAsync({ has_completed_onboarding: true });
      } catch {
        // Non-fatal: the next session asks again if the write never landed.
      }
    }
    onDone();
  }

  // Nothing to ask on this phone: the step passes by itself.
  useEffect(() => {
    if (known && !asks) void leave();
    // `leave` holds itself to once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, asks]);

  const name =
    (chapter.data as { name?: string | null } | undefined)?.name ?? "";
  const title = JOIN_WORDS.notifyTitle(name);

  if (!known || !asks) {
    return (
      <StepFrame step={step} of={of} title={title} foot={null}>
        <Skeleton label={title}>
          <View style={styles.samples}>
            <SkeletonLine width="long" />
            <SkeletonLine width="long" />
          </View>
        </Skeleton>
      </StepFrame>
    );
  }

  return (
    <StepFrame
      step={step}
      of={of}
      title={title}
      foot={
        <>
          <Button
            wide
            variant="main"
            label={
              primer.action === "settings"
                ? JOIN_WORDS.openSettings
                : JOIN_WORDS.turnOnNotifications
            }
            pending={leaving || primer.isRequesting}
            onPress={() => {
              void primer.turnOn().then((outcome) => {
                if (outcome !== null) void leave();
              });
            }}
          />
          <Button
            wide
            variant="quiet"
            label={JOIN_WORDS.notNow}
            pending={leaving || primer.isRequesting}
            onPress={() => {
              void primer.notNow().then((answered) => {
                if (answered) void leave();
              });
            }}
          />
        </>
      }
    >
      {house.data ? (
        <View style={styles.house}>
          <House
            counts={houseCountsFrom(house.data)}
            state="lit"
            chapter={{ name }}
            width={(width - size.screenInset * 2) * 0.6}
          />
        </View>
      ) : null}
      <View style={styles.samples}>
        {JOIN_WORDS.notifySamples(name).map((sample) => (
          <View key={sample.title} style={styles.sample}>
            <Face name={sample.title} shape="thing" size="medium" />
            <View style={styles.sampleWords}>
              <Text style={styles.sampleTitle} numberOfLines={1}>
                {sample.title}
              </Text>
              <Text style={styles.sampleLine}>{sample.line}</Text>
            </View>
          </View>
        ))}
      </View>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  house: { alignItems: "center" },
  samples: { gap: space[2] },
  sample: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  sampleWords: { flex: 1, gap: space[0.5] },
  sampleTitle: { ...text("label", "bold"), color: color.text },
  sampleLine: { ...text("meta"), color: color.textMuted },
});
