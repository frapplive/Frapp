import { opacity } from "@repo/theme/phone";
import { Platform, StyleSheet, Switch as NativeSwitch } from "react-native";
import { selectionHaptic } from "../haptics/haptics.phone";
import { useLock } from "../locked/locked-here";
import { LockedValue } from "../locked/locked.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useOnPlate } from "../stands-on/stands-on";
import { switchLook } from "./switch.look";
import { lockedSwitch, switchInk, type SwitchProps } from "./switch.model";

const useLook = chapterLook(switchLook);

/**
 * The phone's own switch, the one a thumb already knows from its Settings, in
 * the look's colors: its size and its knob's travel are the phone's.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  track,
  disabled = false,
  locked,
}: SwitchProps) {
  const ui = useLook();
  const side = useOnPlate();
  const lock = useLock(locked);
  if (lock) return <LockedValue {...lockedSwitch(checked, lock)} />;
  const paint = (part: "track" | "knob", is: boolean) =>
    colorsOf(ui(part, { ink: switchInk(is, side) })).backgroundColor;
  const off = paint("track", false);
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
      trackColor={{ true: paint("track", true), false: off }}
      // iOS paints the off track from this, not from `trackColor.false`.
      ios_backgroundColor={off}
      thumbColor={paint("knob", checked)}
      // iOS dims its own; Android keeps the colors it was given.
      style={disabled && Platform.OS !== "ios" ? styles.off : undefined}
    />
  );
}

const styles = StyleSheet.create({
  off: { opacity: opacity.disabled },
});
