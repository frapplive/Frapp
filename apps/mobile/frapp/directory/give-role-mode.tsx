import { useState, type ReactNode } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  type Directory,
  type DirectoryRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGiveRoleMode as useSharedGiveRoleMode } from "@repo/hooks/give-role-mode";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { toastLine } from "@repo/validation";
import { tellAs } from "@repo/ui/phone/toast";

export type GiveRoleMode = ReturnType<typeof useGiveRoleMode>;

/**
 * Giving one role to several members (R8Bulk) on the phone: the mode is
 * `@repo/hooks/give-role-mode`'s, shared with web; the phone adds the box
 * each row draws while it is on.
 */
export function useGiveRoleMode(dir: Directory) {
  const mode = useSharedGiveRoleMode(dir, {
    toast: tellAs("give-role-mode: line"),
    failedLine: (error) => toastLine(WORDS.failed, errorCopy(error)),
  });
  return {
    ...mode,
    /** Everyone is there to choose from, not only what a search had found. */
    enter: () => {
      dir.search.setQuery("");
      mode.enter();
    },
    checkbox: (row: DirectoryRow): ReactNode => (
      <Checkbox
        track="give-role-mode: choose"
        checked={mode.chosen.has(row.member.id)}
        onCheckedChange={() => mode.toggle(row)}
        wordless
      >
        {WORDS.choose(row.name)}
      </Checkbox>
    ),
  };
}

/**
 * The bar while the mode is on (R8Bulk on the phone): how many are chosen,
 * then Give a role, which opens the roles the viewer may give (with a find
 * line past eight) and gives the one picked. Once some saves broke, "Try
 * those again" sits beside it. Its Cancel leaves the mode.
 */
export function useGiveRoleBar(
  mode: GiveRoleMode,
  dir: Directory,
): { bar: BarAsks; node: ReactNode } {
  const [picking, setPicking] = useState(false);
  const none = mode.chosen.size === 0;
  return {
    bar: {
      onCancel: mode.leave,
      fact: { title: WORDS.chosen(mode.chosen.size) },
      options:
        mode.failedIds.length > 0
          ? [
              {
                label: WORDS.retryFailed,
                symbol: "history",
                pending: mode.pending,
                onPress: mode.retryFailed,
              },
            ]
          : [],
      main: {
        label: WORDS.giveRole,
        symbol: "invite",
        unmet: none ? WORDS.pickSomeoneFirst : null,
        pending: mode.pending,
        onPress: () => setPicking(true),
      },
    },
    node: (
      <Sheet
        scrolls={false}
        edge="flush"
        open={picking}
        onClose={() => setPicking(false)}
        title={WORDS.giveRole}
        height="tall"
      >
        <PickerList
          value={null}
          options={dir.givableRoles.map((role) => ({
            value: role.id,
            label: role.name,
          }))}
          onPick={(roleId) => {
            setPicking(false);
            mode.give(roleId);
          }}
        />
      </Sheet>
    ),
  };
}
