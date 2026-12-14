import { Linking, StyleSheet, Text, View } from "react-native";
import type { StudyZoneModel } from "@repo/hooks/study/zones";
import { zoneRewardCopy } from "@repo/hooks/study/zones";
import {
  proximityCopy,
  sortByProximity,
  type ProximityMap,
} from "@repo/hooks/study/proximity";
import {
  locationSettingsPath,
  turnOnLocationStep,
} from "@/lib/study/location-settings-path";
import { color, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { PickerList, type PickerOption } from "../../ui/picker";
import { Sheet } from "../../ui/sheet";
import { STUDY_WORDS } from "./study-words";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * The zone picker: the picker sheet every pick-one uses (rulebook § 9),
 * nearest first with how far, the way a store picker lists the closest
 * location first. Without a fix the rows stay as the zones came and say
 * only what each pays. Picking is the commit; the sheet closes.
 */
export function ZoneSheet({
  open,
  zones,
  selectedZoneId,
  proximity,
  onPick,
  onClose,
}: {
  open: boolean;
  zones: readonly StudyZoneModel[];
  selectedZoneId: string | null;
  proximity: ProximityMap | null;
  onPick: (zoneId: string) => void;
  onClose: () => void;
}) {
  const words = usePointWords();
  const options: PickerOption<string>[] = sortByProximity(
    [...zones],
    proximity,
  ).map((zone) => {
    const where = proximity?.get(zone.id) ?? null;
    const reward = zoneRewardCopy(zone, words);
    return {
      value: zone.id,
      label: zone.name,
      detail: where ? `${proximityCopy(where)} · ${reward}` : reward,
    };
  });
  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={onClose}
      title={STUDY_WORDS.zone}
    >
      <PickerList
        value={selectedZoneId}
        options={options}
        onPick={(zoneId) => {
          onPick(zoneId);
          onClose();
        }}
      />
    </Sheet>
  );
}

/**
 * The location primer, on the first Start (`spec/ui/mobile/patterns.md` §
 * Study sessions: "shown on the first Start-session tap, explaining the zone
 * check, never at app launch"). iOS asks once, so the zone check is
 * explained before the system asks, and declining is a quiet Not now.
 *
 * Once the system won't ask again, the only way on is Settings, so that
 * branch opens it and spells out the path (`locationSettingsPath`, which
 * differs by OS and iOS version). The web build has no Settings to open: the
 * line says to allow the site in the browser, and there is no button.
 */
export function PrimerSheet({
  open,
  canAskAgain,
  onAllow,
  onClose,
}: {
  open: boolean;
  canAskAgain: boolean;
  onAllow: () => void;
  onClose: () => void;
}) {
  const words = usePointWords();
  const settingsPath = locationSettingsPath();
  return (
    <Sheet open={open} onClose={onClose} title={STUDY_WORDS.primerTitle}>
      <View style={styles.body}>
        <Text style={styles.copy}>{STUDY_WORDS.primerBody(words)}</Text>
        <View style={styles.points}>
          <Text style={styles.point}>{STUDY_WORDS.primerForeground}</Text>
          <Text style={styles.point}>{STUDY_WORDS.primerStored}</Text>
        </View>
        {canAskAgain ? null : (
          <Text style={styles.copy}>
            {STUDY_WORDS.primerBlocked(turnOnLocationStep(settingsPath))}
          </Text>
        )}
        <View style={styles.actions}>
          <Button label={STUDY_WORDS.primerNotNow} onPress={onClose} />
          {canAskAgain ? (
            <Button
              variant="main"
              label={STUDY_WORDS.primerContinue}
              onPress={onAllow}
            />
          ) : settingsPath !== null ? (
            <Button
              variant="main"
              label={STUDY_WORDS.primerOpenSettings}
              onPress={() => {
                // Closed first: the member comes back from Settings to Start,
                // not to a sheet still saying location is off.
                onClose();
                Linking.openSettings().catch(() => {
                  // The line above says where to go.
                });
              }}
            />
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingTop: space[1],
  },
  copy: { ...text("body"), color: color.text },
  points: { gap: space[1] },
  point: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
    paddingTop: space[2],
  },
});
