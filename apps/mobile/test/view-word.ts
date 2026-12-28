import { act } from "react";
import { CONTROL_WORDS } from "@repo/validation";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";

/**
 * Works a screen's `ViewWord` (`@repo/ui/phone/view-word`) the way a person
 * does: opens the word under a page's name, then reads or presses what is in
 * its list. A page can have a second one further down (an event's sections
 * under the calendar's views), so a view is looked for in each.
 *
 * - `views()`: what each list offers, as a screen reader says it.
 * - `shown()`: what the words say now, "Schedule · 2 filters".
 * - `pick(name)`: opens the word whose list has `name` and presses it.
 * - `openFilter()`: opens the page's filters from the same list.
 */
export function viewWord(tree: () => ReactTestRenderer) {
  const root = () => tree().root;
  const words = () =>
    root().findAll(
      (node) =>
        node.props.testID === "view-word.word" &&
        (node.type as unknown) === "Pressable",
    );
  const press = (node: ReactTestInstance) =>
    act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  const listed = (role: "radio" | "button") =>
    root().findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === role,
    );
  const spoken = (node: ReactTestInstance) =>
    String(node.props.accessibilityLabel);
  /** Every word's list opened in turn, until `found` answers. */
  const look = async <T>(
    found: () => T | undefined,
  ): Promise<T | undefined> => {
    for (const word of words()) {
      await press(word);
      const answer = found();
      if (answer !== undefined) return answer;
      // Put away as a person would, by a press outside it.
      const close = listed("button").filter(
        (node) => spoken(node) === CONTROL_WORDS.close,
      );
      if (close.length > 0) await press(close.at(-1)!);
    }
    return undefined;
  };
  const views = async () => {
    const all: string[] = [];
    await look(() => {
      all.push(...listed("radio").map(spoken));
      return undefined;
    });
    return all;
  };
  return {
    views,
    shown: () => words().map(spoken),
    pick: async (name: string) => {
      const row = await look(() =>
        listed("radio").find((node) => spoken(node).startsWith(name)),
      );
      if (!row) throw new Error(`No view named ${name}`);
      await press(row);
    },
    openFilter: async () => {
      const [word] = words();
      if (!word) throw new Error("No filter");
      await press(word);
      // On a page of one view the word is the filter's own door.
      const row = listed("button").find(
        (node) =>
          node.props.testID !== "view-word.word" &&
          spoken(node).startsWith("Filter"),
      );
      if (row) await press(row);
    },
  };
}
