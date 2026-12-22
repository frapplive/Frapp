import { StyleSheet, Text, View } from "react-native";
import type { StudyZoneModel } from "@repo/hooks/study/zones";
import { zoneRewardCopy } from "@repo/hooks/study/zones";
import { proximityCopy, type ZoneProximity } from "@repo/hooks/study/proximity";
import { color, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { PickerPill } from "../../ui/picker";
import { StudyNotice } from "./study-notice";
import { STUDY_WORDS } from "./study-words";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * Nothing running: where you'll study, and Start studying (R15Profile, "Hours
 * on the phone": "Study starts here, because a session only runs on the
 * phone"). The zone is a picker pill when the chapter has more than one, its
 * name alone when it has one. Under it, where you are from the last fix
 * ("You're here", "0.2 mi away") and what the zone pays, on the line that is
 * always there, so a fix landing never moves the button.
 *
 * Start is never waiting on the fix: the server checks the fix Start sends
 * (`patterns.md` § Study sessions). It greys only without a zone, or after a
 * refusal nothing on this phone can clear, and a press then says why
 * (principle 13).
 */
export function StartLine({
  zone,
  proximity,
  canChooseZone,
  zoneSheetOpen,
  isStarting,
  refusal,
  notice,
  onChooseZone,
  onStart,
}: {
  zone: StudyZoneModel | null;
  proximity: ZoneProximity | null;
  canChooseZone: boolean;
  zoneSheetOpen: boolean;
  isStarting: boolean;
  /**
   * Why Start is withdrawn (a subscription or module refusal), or null: the
   * reason, drawn under it, and the word a press on it says.
   */
  refusal: { word: string; why: string } | null;
  notice: string | null;
  onChooseZone: () => void;
  onStart: () => void;
}) {
  const words = usePointWords();
  const where = proximity ? proximityCopy(proximity) : null;
  const unmet = !zone ? STUDY_WORDS.pickZoneFirst : (refusal?.word ?? null);
  return (
    <View style={styles.block}>
      <View style={styles.line}>
        <View style={styles.zone}>
          {canChooseZone ? (
            <PickerPill
              label={STUDY_WORDS.zone}
              shown={zone?.name ?? null}
              placeholder={STUDY_WORDS.pickZone}
              held={zoneSheetOpen}
              onPress={onChooseZone}
            />
          ) : (
            <Text
              style={styles.zoneName}
              numberOfLines={1}
              accessibilityLabel={
                zone ? `${STUDY_WORDS.zone}: ${zone.name}` : STUDY_WORDS.pickZone
              }
            >
              {zone?.name ?? STUDY_WORDS.pickZone}
            </Text>
          )}
        </View>
        <Button
          variant="main"
          size="base"
          symbol="study"
          label={isStarting ? STUDY_WORDS.starting : STUDY_WORDS.start}
          accessibilityLabel={STUDY_WORDS.start}
          pending={isStarting}
          unmet={unmet}
          onPress={onStart}
        />
      </View>
      {zone ? (
        <Text style={styles.meta} numberOfLines={2}>
          {where ? (
            <Text style={proximity?.inside ? styles.here : styles.away}>
              {where}
              {" · "}
            </Text>
          ) : null}
          {zoneRewardCopy(zone, words)}
        </Text>
      ) : null}
      {refusal ? (
        <Text accessibilityLiveRegion="polite" style={styles.meta}>
          {refusal.why}
        </Text>
      ) : null}
      <StudyNotice notice={notice} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[2], paddingHorizontal: size.screenInset },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    minHeight: size.touch,
  },
  zone: { flex: 1, alignItems: "flex-start" },
  zoneName: { ...text("title"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  here: { color: color.ok },
  away: { color: color.text },
});
