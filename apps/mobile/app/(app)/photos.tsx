import { useEffect } from "react";
import { useRouter } from "expo-router";

/**
 * `/photos`: the chapter's photo albums (#6263, `spec/behavior/photos.md`).
 *
 * Registered on the stack ahead of its screen, because the stack layout is
 * frozen (`spec/ui/mobile/navigation.md` § Hotspot freeze): the screen
 * itself fills this file in a later step of #6263. Nothing links here yet;
 * until then it pops down to You, where Photos will be listed, with
 * `dismissTo` rather than `<Redirect>`, which would stack a second tab
 * navigator (`tasks.tsx`). It draws nothing.
 */
export default function PhotosRoute() {
  const router = useRouter();
  useEffect(() => {
    router.dismissTo("/you");
  }, [router]);
  return null;
}
