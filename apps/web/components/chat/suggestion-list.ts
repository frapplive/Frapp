import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import { ReactRenderer } from "@tiptap/react";
import type {
  SuggestionKeyDownProps,
  SuggestionOptions,
  SuggestionProps,
} from "@tiptap/suggestion";

/**
 * The machinery the composer's suggestion popups share: the `@` mention list
 * (`mention-list.tsx`) and the `+` task list (`task-mention-list.tsx`). Each
 * list owns its rows and its look; this owns the highlight, the keys, and the
 * popup's mount lifecycle.
 */

/** What a suggestion list exposes to its `render` lifecycle. */
export interface SuggestionListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

/**
 * The highlighted row and the keyboard: ArrowUp/ArrowDown wrap through
 * `items`, Enter and Tab pick the highlighted one. While `items` is empty
 * every key passes through, so Enter still sends the message ("+hello").
 *
 * Wires `ref`'s `onKeyDown` itself. Returns the highlight (already clamped),
 * a setter for hover, `pick` for clicks, and `listRef` for the scrolling box.
 */
export function useSuggestionListKeys<T>(
  ref: Ref<SuggestionListHandle>,
  items: readonly T[],
  onPick: (item: T) => void,
) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  // The item list changes on every keystroke (re-filtered); a new list starts
  // at its first row, set during render so the highlight never points into
  // the last list for a frame.
  const [listedFor, setListedFor] = useState(items);
  if (listedFor !== items) {
    setListedFor(items);
    setSelectedIndex(0);
  }

  // Clamped synchronously on every render as well: a keydown arriving in the
  // one-render window after `items` shrank would otherwise read past the end
  // of the new array. Cheap to clamp rather than trust the reset to win.
  const clampedIndex = Math.min(selectedIndex, items.length - 1);

  // Keyboard nav moves `clampedIndex` without any pointer involvement, so
  // nothing else scrolls the row into view — without this, arrowing past the
  // rows the `max-h-64` container shows at once leaves the highlighted option
  // invisible while Enter/Tab still act on it.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current
      ?.querySelector('[role="option"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [clampedIndex]);

  const pick = (index: number) => {
    const item = items[index];
    if (item) onPick(item);
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (items.length === 0) return false;
      if (event.key === "ArrowUp") {
        setSelectedIndex((clampedIndex + items.length - 1) % items.length);
        return true;
      }
      if (event.key === "ArrowDown") {
        setSelectedIndex((clampedIndex + 1) % items.length);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        pick(clampedIndex);
        return true;
      }
      return false;
    },
  }));

  return { selectedIndex: clampedIndex, setSelectedIndex, pick, listRef };
}

/**
 * A suggestion's `render`: mounts `Component` through `ReactRenderer` (inside
 * the editor's React tree, so it has the query client), feeds it
 * `toProps(props)` on start and on each update, closes on Escape, and hands
 * every other key to the list's `onKeyDown`.
 */
export function suggestionPopupRender<
  I,
  A,
  // `ReactRenderer`'s own bound: an interface props type has no index
  // signature, so only `any` admits it.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  P extends Record<string, any>,
>(
  Component: ComponentType<P>,
  toProps: (props: SuggestionProps<I, A>) => P,
): NonNullable<SuggestionOptions<I, A>["render"]> {
  return () => {
    let component: ReactRenderer<SuggestionListHandle, P> | null = null;
    let unmount: (() => void) | null = null;
    return {
      onStart: (props) => {
        component = new ReactRenderer<SuggestionListHandle, P>(Component, {
          props: toProps(props),
          editor: props.editor,
        });
        unmount = props.mount(component.element);
      },
      onUpdate: (props) => {
        component?.updateProps(toProps(props));
      },
      onKeyDown: (props) => {
        if (props.event.key === "Escape") {
          unmount?.();
          unmount = null;
          return true;
        }
        return component?.ref?.onKeyDown(props) ?? false;
      },
      onExit: () => {
        unmount?.();
        unmount = null;
        component?.destroy();
        component = null;
      },
    };
  };
}
