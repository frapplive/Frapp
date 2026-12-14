import { useEffect } from "react";
import { DevSettings } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useIsMutating } from "@tanstack/react-query";
import { updateUserSettingsMutationKey, useUserSettings } from "@repo/hooks";
import { parseShape, type ShapeSetName } from "@repo/theme/tokens";

/**
 * A member's density on the phone (#7947; corners and spacing until then,
 * #6720). The pick lives on
 * their account (`GET` and `PATCH /v1/settings`, `shape`), so it follows
 * them to every device.
 *
 * The phone's components build their styles once, when their module loads,
 * from `./theme`. So the set is read synchronously as `./theme` loads,
 * before any component and before any request could answer, from a copy
 * this phone keeps; a new pick starts the app again to be drawn. The copy is
 * in the keychain only because that is the store a module can read without
 * waiting; it is not a secret.
 */

const KEY = "frapp_shape";

/** This phone's copy of the set; Soft if none is kept or it can't be read. */
export function readShape(): ShapeSetName {
  try {
    return parseShape(SecureStore.getItem(KEY));
  } catch {
    // No keychain (the web build, a test): the tokens as they are.
    return parseShape(null);
  }
}

/**
 * The set every style in this run was built with: read once, as this
 * module loads, which is before `./theme` and so before any component.
 */
export const SHAPE_IN_FORCE: ShapeSetName = readShape();

/** Writes this phone's copy. False when the keychain refused it. */
export async function keepShape(set: ShapeSetName): Promise<boolean> {
  try {
    await SecureStore.setItemAsync(KEY, set);
    return true;
  } catch {
    return false;
  }
}

/**
 * A pick made here: saved to the account, then kept on this phone, then the
 * app starts again so every style is built with it. `notSaved` when the
 * account didn't take it, and nothing changes; `saved` when it did but the
 * app couldn't start itself again: the caller says which.
 */
export async function chooseShape(
  set: ShapeSetName,
  save: (set: ShapeSetName) => Promise<unknown>,
): Promise<"restarting" | "saved" | "notSaved"> {
  try {
    await save(set);
  } catch {
    return "notSaved";
  }
  // A keychain that refuses is not a failed pick: the account has it, and
  // `useShapeFollow` writes the copy again the next time Frapp opens.
  if (!(await keepShape(set))) return "saved";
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
    return "saved";
  }
}

/**
 * Keeps this phone's copy in step with the account. When the settings read
 * answers with a set this phone doesn't hold (picked on another device, or
 * by another member signed in here before), the copy is rewritten quietly
 * and drawn the next time Frapp opens. It never restarts the app: a screen
 * that redrew itself under someone's thumb would be worse than one open in
 * the old set.
 *
 * It waits while a settings save is in flight. A save writes its value into
 * the settings read at once, before the account has taken it, and a copy
 * written from that would outlive a save that then failed, or one still
 * waiting for a connection when Frapp is closed: the next open would draw a
 * set the account never held. `chooseShape` keeps a pick made here itself,
 * after the save.
 */
export function useShapeFollow(): void {
  const saved = useUserSettings().data?.shape;
  const saving =
    useIsMutating({ mutationKey: updateUserSettingsMutationKey }) > 0;
  useEffect(() => {
    if (saving || !saved) return;
    // Parsed, as the start-up read is: a name from a newer build is Soft.
    const set = parseShape(saved);
    if (set !== readShape()) void keepShape(set);
  }, [saved, saving]);
}
