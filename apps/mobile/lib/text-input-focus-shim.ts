import { Platform, TextInput } from "react-native";

/**
 * Expo web only: gives react-native-web's `TextInput.State` the
 * `currentlyFocusedInput()` that React Native has and react-native-web lacks
 * (#5061).
 *
 * ## Why
 *
 * expo-router's stack keyboard manager calls
 * `TextInput.State.currentlyFocusedInput()` when a swipe-back begins.
 * react-native-web's `TextInput.State` only has the older
 * `currentlyFocusedField()`, so on the Expo web build that threw
 * `currentlyFocusedInput is not a function`. (`@gorhom/bottom-sheet`'s text
 * input called it too, until the old sheets went, #8284.)
 *
 * ## What it does
 *
 * The reader wants the focused field (or `null`), and react-native-web's
 * `currentlyFocusedField()` returns that DOM node, so the shim delegates to
 * it. expo-router calls `.blur()` / `.focus()` on it, which a DOM input has.
 *
 * It only fills a gap: when `currentlyFocusedInput` already exists it is left
 * alone, and it is installed only when `Platform.OS === "web"`, so iOS and
 * Android keep React Native's own implementation untouched.
 */

type TextInputStateLike = {
  currentlyFocusedInput?: () => unknown;
  currentlyFocusedField?: () => unknown;
};

/** Returns whether it installed the shim. */
export function installTextInputFocusShim(textInput: {
  State?: TextInputStateLike;
}): boolean {
  const state = textInput.State;
  if (!state || typeof state.currentlyFocusedInput === "function") {
    return false;
  }
  if (typeof state.currentlyFocusedField !== "function") return false;
  // Called through `state` so `this` is react-native-web's TextInputState,
  // which `currentlyFocusedField` reads.
  state.currentlyFocusedInput = () => state.currentlyFocusedField?.() ?? null;
  return true;
}

if (Platform.OS === "web") {
  installTextInputFocusShim(
    TextInput as unknown as { State?: TextInputStateLike },
  );
}
