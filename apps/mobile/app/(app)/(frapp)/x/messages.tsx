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
        // Only an API older than this build answers this. Since this change
        // the API never refuses turning the switch off: an account taken off
        // the allowlist is answered `{ allowed: false, on: false }`, which is
        // `onSuccess` above. A phone build can run ahead of the API it talks
        // to, and the older one refused that account with this code. Either
        // way the new Frapp isn't theirs to stay in, so the way back still
        // leads back.
        if (codeOf(error) === NEW_FRAPP_NOT_ALLOWED) {
          leave();
          return;
        }
        // The words web shows too; Try again only when it can help.
        const { title, body } = newFrappFailureCopy("leave", error);
        alertFailure({ title, error, message: body, retry: switchBack });
      },
    });
  return (
    <EmptyMessages
      leaving={setPreview.isPending}
      onGlassTest={() => router.push("/x/glass-test")}
      onGallery={() => router.push("/x/gallery")}
      onBack={switchBack}
    />
  );
}
