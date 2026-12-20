/**
 * Hides the text cursor in every field, for the phone picture check (#8381)
 * only. The iPhone's cursor fades in and out, so a picture of a field with
 * the cursor in it came out a little different on each take (three takes,
 * three looks), and no setting on the simulator stops the blink. A picture
 * never needs the cursor to show where a field is or what it holds.
 *
 * react-native's exports are getters on a plain CommonJS object, and the
 * app's compiled imports read `TextInput` off that object each time it is
 * used, so swapping the getter here (before the app loads) reaches every
 * field. It has to be the object itself: an `import * as` namespace is a
 * copy. Imported by `entry.ts`, before the app.
 */
import { createElement, forwardRef } from "react";
import type { TextInput, TextInputProps } from "react-native";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the module object itself, not a namespace copy (above)
const ReactNative = require("react-native") as { TextInput: typeof TextInput };

const RealTextInput = ReactNative.TextInput;
const NoCaretTextInput = forwardRef<
  InstanceType<typeof RealTextInput>,
  TextInputProps
>((props, ref) => createElement(RealTextInput, { ...props, caretHidden: true, ref }));
NoCaretTextInput.displayName = "TextInput";
// The statics (State for focus, and the rest) stay the real ones.
Object.assign(NoCaretTextInput, RealTextInput);
Object.defineProperty(ReactNative, "TextInput", {
  configurable: true,
  enumerable: true,
  get: () => NoCaretTextInput,
});

export {};
