import { useState } from "react";
import { useSetPickedRole } from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { MORE_CARD_WORDS } from "@repo/validation";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Joining or leaving a role members pick themselves (#4958), one write at
 * a time: Profile's Pick your roles and a conversation's role picker card
 * both take it. `tapped` is the role a write is out for, which alone shows
 * pending; a refusal is a toast naming the role.
 */
export function usePickRole() {
  const setPicked = useSetPickedRole();
  const [tapped, setTapped] = useState<string | null>(null);
  const pick = (id: string, name: string, join: boolean) => {
    // One write at a time: the rest wait for it.
    if (setPicked.isPending) return;
    setTapped(id);
    setPicked.mutate(
      { id, join },
      {
        onError: (error) =>
          errorToast({
            line: failureLine(
              error,
              join
                ? MORE_CARD_WORDS.joinFailed(name)
                : MORE_CARD_WORDS.leaveFailed(name),
            ),
            track: "use-pick-role: error copy",
          }),
        onSettled: () => setTapped(null),
      },
    );
  };
  return {
    pick,
    /** The role a write is out for, while it is out. */
    tapped: setPicked.isPending ? tapped : null,
  };
}
