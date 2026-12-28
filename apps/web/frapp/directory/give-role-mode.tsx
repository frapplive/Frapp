"use client";

import type { ReactNode } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  type Directory,
  type DirectoryRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGiveRoleMode as useSharedGiveRoleMode } from "@repo/hooks/give-role-mode";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { Picker } from "@repo/ui/web/picker";
import { tellAs } from "@repo/ui/web/toast";

export type GiveRoleMode = ReturnType<typeof useGiveRoleMode>;

/**
 * Giving one role to several members (R8Bulk): the mode is
 * `@repo/hooks/give-role-mode`'s, shared with the phone; web adds the box
 * each row draws while it is on.
 */
export function useGiveRoleMode(dir: Directory) {
  const mode = useSharedGiveRoleMode(dir, {
    toast: tellAs("give-role-mode: line"),
    failedLine: (error) => `${WORDS.failed}. ${errorCopy(error)}`,
  });
  return {
    ...mode,
    checkbox: (row: DirectoryRow): ReactNode => (
      <Checkbox
        checked={mode.chosen.has(row.member.id)}
        onCheckedChange={(checked) => mode.choose(row, checked)}
      >
        <span className="fr:sr-only">{WORDS.choose(row.name)}</span>
      </Checkbox>
    ),
  };
}

/**
 * The header while the mode is on (R8Bulk): how many are chosen, the role to
 * give (a find-a-role list, given the moment it's picked) and Cancel. Once
 * some saves broke, "Try those again" asks again for them alone.
 */
export function GiveRoleBar({
  mode,
  dir,
}: {
  mode: GiveRoleMode;
  dir: Directory;
}) {
  const none = mode.chosen.size === 0;
  return (
    <header className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-2.5 fr:pr-4 fr:pl-pane-pad">
      <h1 className="fr:m-0 fr:min-w-16 fr:flex-1 fr:truncate fr:text-display">
        {WORDS.chosen(mode.chosen.size)}
      </h1>
      {mode.failedIds.length > 0 ? (
        <Button
          label={WORDS.retryFailed}
          size="small"
          pending={mode.pending}
          onClick={mode.retryFailed}
        />
      ) : null}
      <Picker
        label={WORDS.giveRole}
        placeholder={WORDS.giveRole}
        value={null}
        onChange={(roleId) => mode.give(roleId)}
        options={dir.givableRoles.map((role) => ({
          value: role.id,
          label: role.name,
        }))}
        disabled={none || mode.pending}
        align="end"
      />
      <Button
        label={
          mode.failedIds.length === 0 && mode.roleId ? WORDS.done : WORDS.cancel
        }
        size="small"
        onClick={mode.leave}
      />
    </header>
  );
}
