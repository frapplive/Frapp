import type { usePickableRoles } from "@repo/hooks";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { RoleTicks, roleTicksFind } from "../directory/role-ticks";
import { Sheet } from "../ui/sheet";
import { usePickRole } from "./use-pick-role";

/**
 * Pick your roles (#7898 row 2), from Profile's gear: the roles members
 * add and remove themselves (Non-chapter business, #4958) as one list of
 * ticks, each a join or a leave saved at once, as a conversation's role
 * picker card does (`chat/role-picker-card.tsx`). A role an alum holds but
 * may no longer join can only be left. Profile offers it only while there
 * is a role to pick (`usePickableRoles`), as web's pane does.
 */
export function PickRolesSheet({
  open,
  onClose,
  pickable,
}: {
  open: boolean;
  onClose: () => void;
  pickable: ReturnType<typeof usePickableRoles>;
}) {
  const { pick, tapped } = usePickRole();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={WORDS.pickRoles}
      height={roleTicksFind(pickable.roles.length) ? "tall" : "fit"}
    >
      <RoleTicks
        rows={pickable.roles.map((role) => ({
          id: role.id,
          name: role.name,
          held: role.held,
          // Until your own roles are read every role would read as one to
          // join, so the ticks wait; and one write is out at a time, so
          // every tick waits for it rather than drop a second tap unseen.
          disabled:
            !pickable.heldKnown ||
            tapped !== null ||
            (!role.joinable && !role.held),
        }))}
        onToggle={(row, join) => pick(row.id, row.name, join)}
      />
    </Sheet>
  );
}
