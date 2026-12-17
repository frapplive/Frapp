import { Stack } from "expo-router";
import { FrappFonts } from "../../fonts";
import { frappStackScreenLayout } from "../../root/frapp-error";
import { AskHost } from "../../ui/ask-host";
import { FrappUi } from "../../ui/provider";

/**
 * The frame of the screens before the app (`app/(auth)/_layout.tsx`):
 * sign-in, the Terms prompt, joining (Cutover 4.2, #6560), a bid (4.3),
 * founding and the chapter list (4.4), and Welcome back (4.6). The new
 * tree's fonts and provider, but not the shell or its gate, which would
 * send a joiner with no chapter straight back here. Under `(auth)`, so a
 * signed-out invite visit reaches it.
 */
export function JoinLayout() {
  return (
    <FrappFonts>
      <FrappUi>
        <Stack
          screenOptions={{ headerShown: false, animation: "fade" }}
          screenLayout={frappStackScreenLayout}
        />
        <AskHost />
      </FrappUi>
    </FrappFonts>
  );
}
