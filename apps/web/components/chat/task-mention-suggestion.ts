import { ReactRenderer } from "@tiptap/react";
import type {
  SuggestionMatch,
  SuggestionOptions,
  Trigger,
} from "@tiptap/suggestion";
import type { MentionNodeAttrs } from "@tiptap/extension-mention";
import { activeTaskMentionQuery } from "@repo/validation";
import {
  TaskMentionList,
  type TaskMentionListHandle,
  type TaskMentionPickAttrs,
} from "./task-mention-list";

/**
 * Where a `+` search sits before the caret, by the shared rule
 * (`activeTaskMentionQuery` in `@repo/validation`, which the phone reads too):
 * a `+` at the start or after whitespace, then nothing yet or a run opening on
 * a letter. So `+1`, `2 + 2`, `a+b`, `C++` and `+$5` never open it. Replaces
 * the suggestion plugin's own matcher, whose `char` rule would open on `+1`.
 *
 * Reads the text run that ends at the caret, as the plugin's matcher does, so
 * a chip or a line break before it starts the run afresh.
 */
export function findTaskSuggestionMatch({
  $position,
}: Pick<Trigger, "$position">): SuggestionMatch {
  const before = $position.nodeBefore;
  const text = before?.isText ? (before.text ?? "") : "";
  if (!text) return null;
  const active = activeTaskMentionQuery(text, text.length);
  if (!active) return null;
  const textFrom = $position.pos - text.length;
  return {
    range: { from: textFrom + active.start, to: $position.pos },
    query: active.query,
    text: text.slice(active.start),
  };
}

/**
 * The `+` suggestion for the task node (`chatTaskMentionExtension` in
 * `chat-editor.ts`). `enabledRef` is read on each keystroke, for the reason
 * `createMentionSuggestion` reads its roster through a ref: the editor's
 * extensions are built once, before the chapter's modules are known. While it
 * reads false (Tasks off, or the module read not settled) no search opens,
 * and `+` is only a character.
 *
 * No `command`, as in the `@` suggestion: the Mention extension's default
 * inserts the node with a trailing space.
 */
export function createTaskMentionSuggestion(
  enabledRef: { current: boolean },
): Omit<SuggestionOptions<unknown, MentionNodeAttrs>, "editor"> {
  return {
    char: "+",
    allowSpaces: true,
    findSuggestionMatch: (config) =>
      enabledRef.current ? findTaskSuggestionMatch(config) : null,
    // The list reads its own rows (`useTaskMentionOptions`) from the query.
    items: () => [],
    render: () => {
      let component: ReactRenderer<
        TaskMentionListHandle,
        { query: string; command: (attrs: TaskMentionPickAttrs) => void }
      > | null = null;
      let unmount: (() => void) | null = null;
      return {
        onStart: (props) => {
          component = new ReactRenderer(TaskMentionList, {
            props: { query: props.query, command: props.command },
            editor: props.editor,
          });
          unmount = props.mount(component.element);
        },
        onUpdate: (props) => {
          component?.updateProps({
            query: props.query,
            command: props.command,
          });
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
    },
  };
}
