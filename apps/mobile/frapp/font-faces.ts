import { Figtree_300Light } from "@expo-google-fonts/figtree/300Light";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_400Regular_Italic } from "@expo-google-fonts/figtree/400Regular_Italic";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { Figtree_700Bold_Italic } from "@expo-google-fonts/figtree/700Bold_Italic";

/**
 * The Figtree faces the app draws with, keyed by the family name a style
 * carries (`font` and `italicFont` in `@repo/theme/phone`).
 *
 * The root layout registers them before anything mounts. The light face is
 * what a display title is set in; it ships like any other JavaScript asset,
 * over the air (#6444).
 */
export const fontFaces = {
  Figtree_300Light,
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_400Regular_Italic,
  Figtree_700Bold_Italic,
};
