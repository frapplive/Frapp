import { availableNewActions, type ShellAccess } from "@repo/validation";

/** Whether the viewer may start a meeting's minutes, as New offers it. */
export function startsMinutes(access: ShellAccess): boolean {
  return availableNewActions(access).includes("newMinutes");
}
