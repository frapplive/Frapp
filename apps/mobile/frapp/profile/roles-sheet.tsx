import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { color } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Every role you hold, from your Profile's Roles row (Paul, 2026-12-14:
 * "if it's gonna say roles, just show me the roles"): the names as a plain
 * list, and for an officer who may give themselves one, Add role at its
 * foot, which opens the same roles list a member's page gives.
 */
export function RolesSheet({
  open,
  onClose,
  roles,
  onAddRole,
}: {
  open: boolean;
  onClose: () => void;
  roles: readonly { id: string; name: string }[];
  /** Absent when you may give yourself none. */
  onAddRole?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={WORDS.roles}>
      <Group>
        {roles.map((role) => (
          <Row key={role.id} size="base" title={role.name} />
        ))}
        {onAddRole ? (
          <Row
            size="base"
            lead={<Symbol name="plus" tint={color.textMuted} />}
            title={WORDS.addRole}
            onOpen={() => {
              onClose();
              onAddRole();
            }}
          />
        ) : null}
      </Group>
    </Sheet>
  );
}
