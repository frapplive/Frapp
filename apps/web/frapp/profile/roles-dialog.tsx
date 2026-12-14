"use client";

import { Plus } from "lucide-react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Group, Row } from "../ui/row";

/**
 * Your roles, every one, opened from the Roles row on your Profile's card
 * (Paul, 2026-12-14: "if it's gonna say roles, just show me the roles"),
 * the phone's `roles-sheet.tsx` on the web. Plain rows, no chips. An
 * officer who may give roles also gets Add role at the end, the Roles list
 * on yourself.
 */
export function RolesDialog({
  open,
  onOpenChange,
  roles,
  onAddRole,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: readonly { id: string; name: string }[];
  onAddRole?: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.roles}
      actions={
        <Button size="small" onClick={() => onOpenChange(false)}>
          {WORDS.done}
        </Button>
      }
    >
      <Group aria-label={WORDS.roles}>
        {roles.map((role) => (
          <Row key={role.id} title={role.name} />
        ))}
        {onAddRole ? (
          <Row
            lead={<Plus aria-hidden="true" className="fr:size-icon" />}
            title={WORDS.addRole}
            onOpen={onAddRole}
          />
        ) : null}
      </Group>
    </Dialog>
  );
}
