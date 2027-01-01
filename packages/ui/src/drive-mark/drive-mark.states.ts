import type { DriveMarkProps } from "./drive-mark.model";

export const driveMarkStates: Record<string, DriveMarkProps> = {
  "up to date": { state: "current" },
  copying: { state: "copying" },
  "folder unreachable": { state: "lost" },
  "not syncing": { state: "stopped" },
};
