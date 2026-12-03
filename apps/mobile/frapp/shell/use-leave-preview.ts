import { useRouter } from "expo-router";
import { codeOf } from "@repo/api-sdk";
import {
  NEW_FRAPP_NOT_ALLOWED,
  newFrappFailureCopy,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { canTryAgain } from "@repo/hooks/error-copy";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { toast } from "../ui/toast";

/**
 * The way back to the current Frapp: turns the preview switch off, then
 * goes down to today's tabs, which are under the new tree's routes.
 * `replace` would stack a second set of tabs over them
 * (`spec/ui/mobile/navigation.md` § Going back). It goes with the preview
 * switch at the flip.
 *
 * A write that failed says so in the words web's menu says, as a toast,
 * with Try again only where trying again can work.
 */
export function useLeavePreview(): { leave: () => void; leaving: boolean } {
  const router = useRouter();
  const setPreview = useSetNewFrappPreview();
  const down = () => router.dismissTo("/");
  const leave = () =>
    setPreview.mutate(false, {
      onSuccess: down,
      onError: (error) => {
        // Only an API older than this build answers this. The API never
        // refuses turning the switch off: an account taken off the
        // allowlist is answered `{ allowed: false, on: false }`, which is
        // `onSuccess` above. A phone build can run ahead of the API it
        // talks to, and the older one refused that account with this code.
        // Either way the new Frapp isn't theirs to stay in, so the way
        // back still leads back.
        if (codeOf(error) === NEW_FRAPP_NOT_ALLOWED) {
          down();
          return;
        }
        const { title, body } = newFrappFailureCopy("leave", error);
        toast({
          line: `${title}. ${body}`,
          action: canTryAgain(error)
            ? { label: ERROR_CARD_WORDS.retry, onAction: leave }
            : undefined,
        });
      },
    });
  return { leave, leaving: setPreview.isPending };
}
