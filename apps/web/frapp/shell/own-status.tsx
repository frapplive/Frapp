"use client";

import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import {
  dndChoices,
  MEMBER_STATUS_HINT,
  MEMBER_STATUS_LABEL,
  type MemberStatus,
} from "@repo/hooks/member-status";
import {
  OWN_STATUSES,
  useOwnStatusControls,
} from "@repo/hooks/own-status-controls";
import type { MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { clearFailure, tellAs } from "../ui/toast";

export { OWN_STATUSES };

const TRACK = "own-status: line";

/**
 * Your status on web: the account menu at the foot of the sidebar
 * (R10MenuB) and your Profile (R9bStatus, #7437) both set it through this
 * (`ownStatusControls`). A failed line is said by whoever set it.
 */
export function useOwnStatus() {
  return useOwnStatusControls(
    { useOwnStatusAt, useUpdateUserSettings, useUserSettings },
    tellAs(TRACK),
    () => clearFailure(TRACK),
  );
}

/**
 * The four statuses as a menu lists them, the one you have ticked. Do Not
 * Disturb opens its lengths (R15Profile, 3D7 #7439), as today's account
 * menu does: for an hour, eight, until tomorrow morning, or until you turn
 * it off. The account menu and your Profile's status chip both read it.
 */
export function ownStatusEntries(
  status: MemberStatus | null,
  setStatus: (next: MemberStatus, endsAt?: string | null) => void,
  now: Date = new Date(),
): MenuEntry[] {
  return OWN_STATUSES.map((option) => {
    const entry = {
      label: MEMBER_STATUS_LABEL[option],
      detail: MEMBER_STATUS_HINT[option],
      icon: <S.presence aria-hidden="true" />,
      checked: option === status,
      onSelect: () => setStatus(option),
    };
    if (option !== "dnd") return entry;
    return {
      ...entry,
      onSelect: () => undefined,
      submenu: dndChoices(now).map((choice) => ({
        label: choice.label,
        track: "own-status: choice label",
        icon: <S.presence aria-hidden="true" />,
        trailing: choice.detail ?? undefined,
        onSelect: () => setStatus("dnd", choice.endsAt()),
      })),
    };
  });
}
