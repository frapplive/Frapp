import * as SecureStore from "expo-secure-store";
import { parseShape, type ShapeSetName } from "../tokens";

/**
 * This phone's copy of a member's density (#7947; #6720). The pick itself
 * lives on their account, and `apps/mobile/frapp/shape.ts` keeps the two in
 * step.
 *
 * Components build their styles once, when their module loads, from
 * `./index`. So the set is read synchronously as that loads, before any
 * component and before any request could answer; a new pick starts the app
 * again to be drawn. The copy is in the keychain only because that is the
 * store a module can read without waiting; it is not a secret.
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

/** The set every style in this run was built with: read once, here. */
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
