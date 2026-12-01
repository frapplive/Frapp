import { Redirect, Slot } from "expo-router";
import { useNewFrappPreview } from "@repo/hooks";
import { FrappFonts } from "@/frapp/fonts";
import { FrappShell } from "@/frapp/shell/frapp-shell";

/**
 * The new Frapp's routes on the phone (UI cutover, #6440; `spec/ui/cutover.md`).
 * Under `(app)`, so the auth gate covers them. Only an account whose preview
 * switch is on stays here; anyone else, or a link followed after the switch
 * went off, goes to today's app. The API decides, not the route.
 */
export default function NewFrappLayout() {
  const preview = useNewFrappPreview();
  if (preview.isPending) return null;
  if (!preview.data?.on) return <Redirect href="/" />;
  return (
    <FrappFonts>
      <FrappShell>
        <Slot />
      </FrappShell>
    </FrappFonts>
  );
}
