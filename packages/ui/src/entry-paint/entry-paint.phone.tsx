import { color } from "@repo/theme/phone";
import { Platform, type TextInputProps } from "react-native";
import type { useAccent } from "../around/around.phone";
import { pressedByKey } from "../hold-content/hold-content.model";

/**
 * What the system draws in and around a field, set once for every text
 * control (#6721): a dark keyboard on iPhone (`keyboardAppearance` is
 * iOS-only; Android's keyboard follows its own theme, and the new tree adds no
 * accessory bar above it), the caret and the selection handles in
 * the chapter's color, as web's caret is, and the placeholder. iOS takes one
 * tint for the caret and the handles and lightens it for the highlight.
 * Android paints the highlight in `selectionColor` as given, behind the
 * words, so there it is the chapter's tint (white words stay legible on it)
 * and the caret and the handles take the color.
 */
export function entryPaint(accent: ReturnType<typeof useAccent>) {
  return {
    keyboardAppearance: "dark",
    placeholderTextColor: color.textFaint,
    ...(Platform.OS === "android"
      ? {
          selectionColor: accent.subtleBg,
          cursorColor: accent.text,
          selectionHandleColor: accent.text,
        }
      : { selectionColor: accent.text }),
  } as const satisfies Partial<TextInputProps>;
}

/**
 * What the keyboard's own button does. It can open a screen and is no touch, so
 * the wait for that screen begins here.
 */
export const onKeyboardButton = (then: TextInputProps["onSubmitEditing"]) =>
  then &&
  ((event: Parameters<typeof then>[0]) => {
    pressedByKey();
    then(event);
  });
