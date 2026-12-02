import { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import { useNewFrappPreview } from "@repo/hooks";
import { FrappFonts } from "@/frapp/fonts";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { NEW_FRAPP_SCREEN } from "@/frapp/shell/stack";
import { FrappUi } from "@/frapp/ui/provider";

/**
 * The new Frapp's routes on the phone (UI cutover, #6440; `spec/ui/cutover.md`).
 * Under `(app)`, so the auth gate covers them. Only an account whose preview
 * switch is on stays here; anyone else, or a link followed after the switch
 * went off, goes to today's app. The API decides, not the route.
 *
 * `FrappUi` is the new tree's provider: the chapter's colour, the member's
 * accessibility settings, the new tree's own face paint, and the layer its
 * sheets, menus and dialogs draw in.
 *
 * Going there pops down to the tabs under this route (`dismissTo`), never
 * `<Redirect>`, which replaces this route with the tabs and so stacks a
 * second tab navigator over the first (`spec/ui/mobile/navigation.md`
 * § Going back), as `app/(app)/ask.tsx` does.
 */
export default function NewFrappLayout() {
  const router = useRouter();
  const preview = useNewFrappPreview();
  const on = preview.data?.on === true;
  const leaving = !preview.isPending && !on;
  useEffect(() => {
    if (leaving) router.dismissTo("/");
  }, [leaving, router]);
  if (!on) return null;
  return (
    <FrappFonts>
      <FrappUi>
        <FrappShell>
          <Stack screenOptions={NEW_FRAPP_SCREEN} />
        </FrappShell>
      </FrappUi>
    </FrappFonts>
  );
}
