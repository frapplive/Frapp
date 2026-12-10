import { act } from "react";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";

type Label = string | RegExp;

/**
 * Finds and presses a rendered screen's controls by `accessibilityLabel`, the
 * name a screen reader reads, so a spec drives a screen the way a VoiceOver
 * user would. Takes the tree as a getter, since a spec draws it afresh in
 * each test.
 *
 * - `find(label, handler)`: the elements named `label` (exact, or a pattern)
 *   that carry a `handler` function, `onPress` unless told otherwise.
 * - `press(label)` / `longPress(label)`: calls the first one's handler with a
 *   touch at the origin, and throws when nothing by that name is there.
 */
export function pressByLabel(tree: () => ReactTestRenderer) {
  const find = (label: Label, handler = "onPress"): ReactTestInstance[] =>
    tree().root.findAll(
      (node) =>
        typeof node.props[handler] === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        (typeof label === "string"
          ? node.props.accessibilityLabel === label
          : label.test(node.props.accessibilityLabel)),
    );
  const fire = async (label: Label, handler: string, verb: string) => {
    const [node] = find(label, handler);
    if (!node) throw new Error(`Nothing to ${verb} named ${String(label)}`);
    await act(async () =>
      node.props[handler]({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  return {
    find,
    press: (label: Label) => fire(label, "onPress", "press"),
    longPress: (label: Label) => fire(label, "onLongPress", "hold"),
  };
}
