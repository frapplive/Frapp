import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useGateOpen } from "@repo/hooks/kept-gate";
import {
  WHATS_NEW_HOST_WORDS,
  formatReleaseNoteDate,
  releaseNoteChangesByDate,
  whatsNewPreview,
} from "@repo/validation";
import { useWhatsNewDecision } from "@/lib/whats-new-decision";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { size, space } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import { ReleaseLine } from "@repo/ui/phone/release-line";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Sheet } from "@repo/ui/phone/sheet";
import { SHELL_PATHS } from "./places";

export { WHATS_NEW_OPEN_DELAY_MS } from "@/lib/whats-new-decision";

/**
 * What's new opening by itself in the phone's new Frapp (#6697), once,
 * after an update brings a new entry or new lines in the newest one. The
 * decision is today's host's, shared (`lib/whats-new-decision.ts`): the rule
 * is `decideWhatsNew` in `@repo/validation`, over the same phone markers and
 * the account's own record (#4043), so a tester who moves between the two
 * apps is shown an entry once.
 *
 * The layout mounts it inside the gate (`AppGate`), and it waits for the
 * gate to open (`useGateOpen`), so nothing is decided until the account may
 * see the app.
 *
 * Drawn as the system's sheet, with web's words (`WHATS_NEW_HOST_WORDS`):
 * the first few changes under their dates, the phone's own and the latest
 * update's first (`whatsNewPreview`), each with the part of the app it
 * changed, and the one way to the rest. It closes by Done, a tap outside, a
 * drag down, Android's back or a screen reader's escape.
 */
export function WhatsNewHost() {
  return useGateOpen() ? <WhatsNew /> : null;
}

function WhatsNew() {
  const router = useRouter();
  const fresh = useFreshReleaseLines();
  const { shown, presented, close } = useWhatsNewDecision();

  useEffect(() => {
    if (shown) presented();
  }, [shown, presented]);

  if (!shown) return null;
  const preview = whatsNewPreview(shown.notes, "phone", fresh);

  return (
    <Sheet open onClose={close} title={WHATS_NEW_HOST_WORDS.title}>
      <View style={styles.body}>
        {releaseNoteChangesByDate(preview.changes).map((day) => (
          <View key={day.date} style={styles.day}>
            <SectionHeader title={formatReleaseNoteDate(day.date)} />
            <Group>
              {day.changes.map((change) => (
                <ReleaseLine key={change.line} change={change} grouped />
              ))}
            </Group>
          </View>
        ))}
        <View style={styles.seeAll}>
          <LinkButton
            label={WHATS_NEW_HOST_WORDS.seeAll}
            onPress={() => {
              close();
              router.push(SHELL_PATHS.whatsNew);
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingTop: space[2], paddingBottom: space[2] },
  day: { gap: space[1] },
  seeAll: {
    alignItems: "flex-start",
    minHeight: size.controlSmall,
    justifyContent: "center",
  },
});
