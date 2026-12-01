import { useRouter } from "expo-router";
import { useSetNewFrappPreview } from "@repo/hooks";
import { EmptyMessages } from "@/frapp/shell/empty-messages";

/** Messages in the new Frapp (cutover Stage 0, #6443): the empty shell. */
export default function NewFrappMessages() {
  const router = useRouter();
  const setPreview = useSetNewFrappPreview();
  return (
    <EmptyMessages
      leaving={setPreview.isPending}
      onGlassTest={() => router.push("/x/glass-test")}
      onBack={() =>
        setPreview.mutate(false, { onSuccess: () => router.replace("/") })
      }
    />
  );
}
