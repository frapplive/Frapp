"use client";

import { useState } from "react";
import { usePickableRoles, useSetPickedRole } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { MORE_CARD_WORDS } from "@repo/validation";
import { RoleToggleList } from "../directory/member-roles";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { errorToast } from "@repo/ui/web/toast";

/**
 * Pick your roles (#7898 row 2): the roles your chapter lets members give
 * themselves (Non-chapter business, #4958), each ticked while you hold it, as
 * Discord's Channels & Roles picker hands them out. A press joins or leaves
 * at once, the same write a role picker card in a conversation makes
 * (`useSetPickedRole`); Done closes. Offered from Profile's gear only while
 * there is a role to pick (`usePickableRoles`).
 */
export function PickRolesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={WORDS.pickRoles}
      actions={
        <Button
          label={WORDS.done}
          size="small"
          onClick={() => onOpenChange(false)}
        />
      }
    >
      {open ? <PickRolesList /> : null}
    </Dialog>
  );
}

function PickRolesList() {
  const pickable = usePickableRoles();
  const setPicked = useSetPickedRole();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const mark = (id: string, on: boolean) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const toggle = (id: string) => {
    const role = pickable.roles.find((each) => each.id === id);
    // Until your own roles are read every role reads as not held, so a
    // press would join one you hold (#4958 review); one pick at a time, as
    // the phone's sheet takes them.
    if (!role || !pickable.heldKnown || pending.size > 0) return;
    const join = !role.held;
    if (join && !role.joinable) return;
    mark(id, true);
    setPicked
      .mutateAsync({ id, join })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(
            error,
            join
              ? MORE_CARD_WORDS.joinFailed(role.name)
              : MORE_CARD_WORDS.leaveFailed(role.name),
          ),
          track: "pick-roles: error copy",
        }),
      )
      .finally(() => mark(id, false));
  };

  return (
    <RoleToggleList
      rows={pickable.roles.map((role) => ({
        id: role.id,
        name: role.name,
        held: role.held,
      }))}
      // Every row waits while your roles are read or a pick is saving.
      pending={
        !pickable.heldKnown || pending.size > 0
          ? new Set(pickable.roles.map((role) => role.id))
          : pending
      }
      onToggle={toggle}
      label={WORDS.pickRoles}
    />
  );
}
