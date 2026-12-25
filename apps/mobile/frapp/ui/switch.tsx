import { Platform, StyleSheet, Switch as NativeSwitch } from "react-native";
import { LOCKED_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { color, opacity } from "@repo/theme/phone";
import { LockedValue, useLock } from "./locked";
import { pressTag } from "./press-name";
import { useAccent } from "./provider";

/**
 * A switch: one setting that is on or off, and takes effect the moment it
 * is pressed, with no Save. The boards' `.tg`,
 * first needed on the phone by a channel's details ("Pinned to the top of
 * your list", #7038), as on web.
 *
 * It is the phone's own switch, the one a thumb already knows from its
 * Settings, painted in the new look: on wears the chapter's colour, because
 * a switch that is on is a thing that is on; off is a quiet
 * track. It has no words of its own: the row it sits in names it, and
 * `label` says the same to a screen reader.
 *
 * A viewer who can't change it sees a fact, not a greyed switch (Paul,
 * 2026-12-14), as on web: pass `locked` (the reason, or `true` for the
 * plain one) and it draws "On" or "Off" with a lock whose word says why.
 * `disabled` stays for a moment it can't be pressed (a save out, offline).
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  track,
  disabled = false,
  locked,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What it turns on, for a screen reader: the words of its row. */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  disabled?: boolean;
  /** The viewer can't change it: why, or `true` for the plain reason. */
  locked?: string | boolean | null;
}) {
  const accent = useAccent();
  const lock = useLock(locked);
  if (lock) {
    return (
      <LockedValue why={typeof lock === "string" ? lock : null}>
        {checked ? LOCKED_WORDS.on : LOCKED_WORDS.off}
      </LockedValue>
    );
  }
  return (
    <NativeSwitch
      {...pressTag(track ?? label)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      value={checked}
      disabled={disabled}
      onValueChange={(next) => {
        selectionHaptic();
        onCheckedChange(next);
      }}
      trackColor={{ true: accent.primary, false: color.fillActive }}
      // iOS paints the off track from this, not from `trackColor.false`.
      ios_backgroundColor={color.fillActive}
      thumbColor={checked ? accent.onPrimary : color.textMuted}
      // iOS dims its own; Android keeps the colours it was given.
      style={disabled && Platform.OS !== "ios" ? styles.off : undefined}
    />
  );
}

const styles = StyleSheet.create({
  off: { opacity: opacity.disabled },
});
