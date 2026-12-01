import type { ReactNode } from "react";
import { useFonts } from "expo-font";
import { fontFaces } from "./theme";

/**
 * Registers the new tree's Figtree faces before anything in it draws.
 *
 * The app's root layout registers the faces the current app uses; the new
 * tree adds the ones only it draws with (the light face of a display title,
 * and medium), here rather than there, because the root layout is one of the
 * phone's frozen files until the flip (`spec/ui/mobile/navigation.md`
 * § Hotspot freeze). A face the root already registered is not loaded twice.
 *
 * A failed load still draws: text falls back to the system face, as the root
 * layout's own loader does.
 */
export function FrappFonts({ children }: { children: ReactNode }) {
  const [loaded, error] = useFonts(fontFaces);
  if (!loaded && !error) return null;
  return children;
}
