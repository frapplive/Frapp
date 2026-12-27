"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { useLock } from "../locked/locked-here";
import { LockedValue } from "../locked/locked.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { PLATE_FOCUS_CLASSES, useOnPlate } from "../stands-on/stands-on.web";
import type { SwitchLook } from "./switch.look";
import { lockedSwitch, switchInk, type SwitchProps } from "./switch.model";

const uiClass = webLook<SwitchLook>("switch");

const TRACK_CLASS = `fr:inline-flex fr:shrink-0 fr:cursor-pointer fr:transition-colors fr:disabled:cursor-default fr:disabled:opacity-disabled ${REACH_CLASS}`;
/** Across the track: its own width, less the knob and the room round it. */
const KNOB_CLASSES = {
  on: "fr:transition-transform fr:translate-x-4",
  off: "fr:transition-transform fr:translate-x-0",
} as const;

export function Switch({
  checked,
  onCheckedChange,
  label,
  track,
  disabled,
  locked,
}: SwitchProps) {
  const lock = useLock(locked);
  const side = useOnPlate();
  if (lock) return <LockedValue {...lockedSwitch(checked, lock)} />;
  const ink = switchInk(checked, side);
  const focusClass = side ? PLATE_FOCUS_CLASSES[side] : FOCUS_CLASS;
  return (
    <button
      {...pressAttributes(track ?? label)}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={uiClass("track", { ink }, `${TRACK_CLASS} ${focusClass}`)}
    >
      <span
        aria-hidden="true"
        className={uiClass(
          "knob",
          { ink },
          KNOB_CLASSES[checked ? "on" : "off"],
        )}
      />
    </button>
  );
}
