import { StyleSheet, View } from "react-native";
import type { channelNotificationState } from "@repo/hooks";
import { CHANNEL_NOTIFICATIONS_LABEL } from "@repo/hooks";
import {
  END_MUTE_LABEL,
  MUTE_FOR_A_WHILE_LABEL,
  type ChannelNotificationPick,
} from "@repo/validation";
import { PickerList, type PickerOption } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { color, space } from "@repo/theme/phone";

/**
 * A conversation's notification levels, then how long to mute it for, or
 * the mute that is running and a way to end it (#7833, #7899): the sheet
 * every Notifications row on the phone opens, a channel's or a direct
 * conversation's, from its long press or its header's More, where web opens
 * a submenu. Picking is the commit, and closes the sheet.
 *
 * `state` is `useChannelRowMenuModel`'s `notificationsOf`, and the writes
 * its `writes`, so the levels, the lengths and their words are web's.
 */
export function NotificationSheet({
  open,
  state,
  onClose,
  onPick,
  onMute,
  onUnmute,
}: {
  open: boolean;
  state: ReturnType<typeof channelNotificationState> | null;
  onClose: () => void;
  onPick: (level: ChannelNotificationPick) => void;
  onMute: (ms: number) => void;
  onUnmute: () => void;
}) {
  const levels: PickerOption<ChannelNotificationPick>[] = state
    ? state.levels.map((level) => ({
        value: level.value,
        label: level.label,
        detail: level.detail,
      }))
    : [];
  const done = (act: () => void) => () => {
    onClose();
    act();
  };
  return (
    <Sheet open={open} onClose={onClose} title={CHANNEL_NOTIFICATIONS_LABEL}>
      {state ? (
        <>
          <PickerList<ChannelNotificationPick>
            inline
            value={state.picked}
            options={levels}
            onPick={(level) => {
              onClose();
              if (level !== state.picked) onPick(level);
            }}
          />
          {state.mutedUntil ? (
            <Group>
              <Row
                size="compact"
                lead={
                  <Symbol
                    name="notifications"
                    size="small"
                    tint={color.textMuted}
                  />
                }
                title={END_MUTE_LABEL}
                meta={state.mutedLabel ?? undefined}
                onOpen={done(onUnmute)}
              />
            </Group>
          ) : state.muteLengths.length > 0 ? (
            <View style={styles.mute}>
              <SectionHeader title={MUTE_FOR_A_WHILE_LABEL} />
              <Group>
                {state.muteLengths.map((length) => (
                  <Row
                    key={length.key}
                    size="compact"
                    lead={
                      <Symbol
                        name="hours"
                        size="small"
                        tint={color.textMuted}
                      />
                    }
                    title={length.label}
                    onOpen={done(() => onMute(length.ms))}
                  />
                ))}
              </Group>
            </View>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mute: { marginTop: space[4], gap: space[1] },
});
