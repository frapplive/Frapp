import { DevSettings } from "react-native";
import * as SecureStore from "expo-secure-store";
import { parseShapeChoice, type ShapeChoice } from "@repo/theme/tokens";

/**
 * The preview's corners-and-spacing switch on the phone (#6720): Paul tries
 * each set of radii and margins, then picks one, and the pick is written
 * into the tokens. Temporary: this file, its sheet and `shapeSets` go in the
 * PR that settles the tokens.
 *
 * The phone's components build their styles once, when their module loads,
 * from `../theme`. So the pick is read synchronously as `../theme` loads,
 * before any component, and a new pick starts the app again to be drawn. It
 * is kept in the keychain only because that is the store a module can read
 * without waiting; it is not a secret.
 */

const KEY = "frapp_shape_preview";

/** The pick as it was when the app started; today's if none or unreadable. */
export function readShapeChoice(): ShapeChoice {
  try {
    return parseShapeChoice(SecureStore.getItem(KEY));
  } catch {
    // No keychain (the web build, a test): today's tokens.
    return parseShapeChoice(null);
  }
}

/**
 * The pick every style in this run was built with: read once, as this
 * module loads, which is before `../theme` and so before any component.
 */
export const SHAPE_IN_FORCE: ShapeChoice = readShapeChoice();

/**
 * Keeps a new pick and starts the app again so every style is built with
 * it. `kept` when it was kept but the app couldn't start itself again, and
 * `notKept` when it couldn't be kept: the caller says which.
 */
export async function chooseShape(
  choice: ShapeChoice,
): Promise<"restarting" | "kept" | "notKept"> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(choice));
  } catch {
    return "notKept";
  }
  try {
    // In development (Expo Go) expo-updates refuses to reload; the
    // developer menu's reload does the same job there.
    if (__DEV__) {
      DevSettings.reload();
    } else {
      // Loaded on use, so the theme every component imports doesn't pull
      // the updater in with it.
      const Updates = await import("expo-updates");
      await Updates.reloadAsync();
    }
    return "restarting";
  } catch {
    return "kept";
  }
}
