import { useRouter } from "expo-router";
import { codeOf } from "@repo/api-sdk";
import {
  NEW_FRAPP_NOT_ALLOWED,
  newFrappFailureCopy,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { EmptyMessages } from "@/frapp/shell/empty-messages";
import { alertFailure } from "@/lib/failure-alert";

/** Messages in the new Frapp (cutover Stage 0, #6443): the empty shell. */
export default function NewFrappMessages() {
  const router = useRouter();
  const setPreview = useSetNewFrappPreview();
  // Down to today's Chat home, in the tabs under this screen. `replace`
  // would stack a second set of tabs over them.
  const leave = () => router.dismissTo("/");
  const switchBack = () =>
    setPreview.mutate(false, {
      onSuccess: leave,
      onError: (error) => {
        // Taken off the allowlist since the switch was read: the new Frapp
        // isn't theirs to stay in, so the way back still leads back.
        if (codeOf(error) === NEW_FRAPP_NOT_ALLOWED) {
          leave();
          return;
        }
        // The words web shows too; Try again only when it can help.
        const { title, body } = newFrappFailureCopy("leave", error);
        alertFailure({ title, error, message: body, retry: switchBack });
      },
    });
  return <EmptyMessages leaving={setPreview.isPending} onBack={switchBack} />;
}
