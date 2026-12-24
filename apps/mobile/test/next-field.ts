import { act } from "react";
import type { ReactTestRenderer } from "react-test-renderer";

/**
 * The new step's field takes the keyboard, as `autoFocus` has it do on a
 * phone, where a focus is heard by every view around the field. The stub's
 * fields never take one. It is what `FieldRelay` waits for before it lets the
 * last step's field go; with nothing waiting it does nothing.
 */
export function nextFieldTakesKeyboard(tree: ReactTestRenderer) {
  const [around] = tree.root.findAll(
    (node) =>
      (node.type as unknown) === "View" &&
      typeof node.props.onFocus === "function",
  );
  act(() => around?.props.onFocus());
}
