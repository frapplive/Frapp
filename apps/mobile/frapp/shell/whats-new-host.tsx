import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useNewFrappNotice } from "@repo/hooks";
import {
  WHATS_NEW_HOST_WORDS,
  formatReleaseNoteDate,
  releaseNoteChangeMeta,
  releaseNoteChangesByDate,
  whatsNewPreview,
  type ReleaseNotePlace,
} from "@repo/validation";
import { useWhatsNewDecision } from "@/lib/whats-new-decision";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { color, scrollbar, size, space, text } from "../theme";
import { Group } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { SHELL_PATHS } from "./places";

export { WHATS_NEW_OPEN_DELAY_MS } from "@/lib/whats-new-decision";

/**
 * What's new opening by itself in the phone's new Frapp (#6697), once,
 * after an update brings a new entry or new lines in the newest one. The
 * decision is today's host's, shared (`lib/whats-new-decision.ts`): the rule
 * is `decideWhatsNew` in `@repo/validation`, over the same phone markers and
 * the account's own record (#4043), so a tester who moves between the two
 * apps is shown an entry once. Today's host sits out under these routes.
 *
 * The layout mounts it inside the gate (`AppGate`), so nothing is decided
 * until the account may see the new Frapp. It waits, too, while the new
 * Frapp's first-time notice is due (`NewFrappNotice`, #6484), so the two
 * never stack; once that closes, it checks as usual.
 *
 * Drawn as the system's sheet, with web's words (`WHATS_NEW_HOST_WORDS`):
 * the first few changes under their dates, the phone's own and the latest
 * update's first (`whatsNewPreview`), each with the part of the app it
 * changed, and the one way to the rest. It closes by Done, a tap outside, a
 * drag down, Android's back or a screen reader's escape.
 */
export function WhatsNewHost() {
  const router = useRouter();
  const fresh = useFreshReleaseLines();
  const notice = useNewFrappNotice();
  const { shown, presented, close } = useWhatsNewDecision({
    enabled: !notice.due,
  });

  useEffect(() => {
    if (shown) presented();
  }, [shown, presented]);

  if (!shown) return null;
  const preview = whatsNewPreview(shown.notes, "phone", fresh);

  return (
    <Sheet
      scrolls={false}
      open
      onClose={close}
      title={WHATS_NEW_HOST_WORDS.title}
    >
      <ScrollView
        indicatorStyle={scrollbar.indicatorOnPhone}
        contentContainerStyle={styles.body}
      >
        {releaseNoteChangesByDate(preview.changes).map((day) => (
          <View key={day.date} style={styles.day}>
            <SectionHeader title={formatReleaseNoteDate(day.date)} />
            <Group>
              {day.changes.map((change) => (
                <WhatsNewChange
                  key={change.line}
                  line={change.line}
                  place={change.place}
                />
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
      </ScrollView>
    </Sheet>
  );
}

/**
 * One change: what part of the app it touched, then the line itself, which
 * wraps (a list row's title would cut a release line short).
 */
function WhatsNewChange({
  line,
  place,
}: {
  line: string;
  place: ReleaseNotePlace;
}) {
  const meta = releaseNoteChangeMeta(line, place);
  return (
    <View
      accessible
      accessibilityLabel={`${meta}. ${line}`}
      style={styles.change}
    >
      <Text style={styles.meta}>{meta}</Text>
      <Text style={styles.line}>{line}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingTop: space[2], paddingBottom: space[2] },
  day: { gap: space[1] },
  change: {
    gap: space[0.5],
    paddingLeft: size.controlInset,
    paddingRight: space[3],
    paddingVertical: space[3],
  },
  meta: { ...text("meta"), color: color.textMuted },
  line: { ...text("body"), color: color.text },
  seeAll: {
    alignItems: "flex-start",
    paddingHorizontal: size.screenInset,
    minHeight: size.controlSmall,
    justifyContent: "center",
  },
});
