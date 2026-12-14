import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { usePickableRoles, useSetPickedRole } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { MORE_CARD_WORDS } from "@repo/validation";
import { size, space } from "../theme";
import { Checkbox } from "../ui/checkbox";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

/**
 * Pick your roles (#7898 row 2), from Profile's "...": the roles members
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
  const setPicked = useSetPickedRole();
  // The row a write is out for: one at a time, as the card takes them.
  const [tapped, setTapped] = useState<string | null>(null);
  const pick = (id: string, name: string, join: boolean) => {
    if (setPicked.isPending) return;
    setTapped(id);
    setPicked.mutate(
      { id, join },
      {
        onError: (error) =>
          toast({
            line: errorCopy(
              error,
              join
                ? MORE_CARD_WORDS.joinFailed(name)
                : MORE_CARD_WORDS.leaveFailed(name),
            ),
          }),
        onSettled: () => setTapped(null),
      },
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title={WORDS.pickRoles}>
      <View style={styles.body}>
        {pickable.roles.map((role) => (
          <Checkbox
            key={role.id}
            checked={role.held}
            // Until your own roles are read every role would read as one to
            // join, so the ticks wait.
            disabled={
              !pickable.heldKnown ||
              tapped === role.id ||
              (!role.joinable && !role.held)
            }
            onCheckedChange={(join) => pick(role.id, role.name, join)}
          >
            {role.name}
          </Checkbox>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
});
