import { View } from "react-native";
import type { Findable } from "@repo/hooks/findable";
import { BETWEEN_WORDS } from "@repo/validation";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { SwitchRow } from "./switch-row";

/**
 * Settings › Chat's switch that lets people at other chapters find the member
 * (`useFindable`), with what is true of an officer either way under it.
 */
export function FindableSection(findable: Findable) {
  return (
    <View>
      <SectionHeader title={BETWEEN_WORDS.otherChapters} />
      {"failed" in findable ? (
        <ErrorCard {...findable.failed} onRetry={findable.failed.retry} />
      ) : (
        <>
          <Group>
            <SwitchRow
              settingId="findable"
              copy={findable.copy}
              setting={findable.setting}
            />
          </Group>
          {findable.note ? <GroupNote>{findable.note}</GroupNote> : null}
        </>
      )}
    </View>
  );
}
