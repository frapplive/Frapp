import {
  DRIVE_STATE_MARK,
  type DriveSyncState,
} from "@repo/hooks/google-drive-line";

export type DriveMarkProps = { state: DriveSyncState };

const { box, symbolBox } = DRIVE_STATE_MARK;
/** A length in the symbol's units, as a share of its side. */
export const ofSymbol = (units: number) =>
  `${(units / symbolBox) * 100}%` as const;
export const DRIVE_MARK_BOX = `0 0 ${box} ${box}`;
