import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { MentionPick } from "@repo/validation";
import type {
  InlineMessageEditorHandle,
  InlineMessageEditorProps,
} from "@/components/chat/inline-message-editor";

/**
 * The one stand-in for the chat's own editor (`InlineMessageEditor`), whose
 * ProseMirror view draws no document in jsdom (see `composer.spec`'s note).
 * Its users' contract with it is props, kept here on a textarea so their own
 * behaviour stays testable; the editor's document and keys are tested in
 * `inline-message-editor.spec.tsx`.
 *
 * - It loads `value` on mount and again whenever `resetKey` changes.
 * - Enter is `onSave`, Shift+Enter a line break; Escape is `onCancel` and
 *   taken, as Tiptap's keymap takes it.
 * - `focus()` focuses it, and `autoFocus` (on by default, as the editor's)
 *   focuses it on mount. `data-chips` says whether `chips` was passed.
 * - An `@` name from `STUB_PICKS` typed into it reads as a pick from the `@`
 *   list. A name already in the loaded text is no pick, as a chip
 *   `buildEditDoc` loads carries no member id.
 * - `closeMentionList()` reads `stubMentionList.open`, and closes it: set it
 *   to stand for an open `@` list.
 *
 * Usage, in a spec whose component imports the editor (or
 * `./deferred-inline-editor`, which loads it):
 *
 * ```ts
 * vi.mock("./inline-message-editor", async () => ({
 *   InlineMessageEditor: (await import("@/tests/inline-editor-stub"))
 *     .StubInlineEditor,
 * }));
 * ```
 *
 * `lastStubEditorProps()` is the props of the stub drawn last. Reset
 * `stubMentionList.open` in `beforeEach` when a spec sets it.
 */
export const STUB_PICKS: readonly MentionPick[] = [
  { user_id: "22222222-2222-4222-8222-222222222222", label: "Alice Chen" },
  { user_id: "u-jane", label: "Jane Doe" },
];

export const stubMentionList = { open: false };

let lastProps: InlineMessageEditorProps | null = null;

export function lastStubEditorProps(): InlineMessageEditorProps | null {
  return lastProps;
}

export const StubInlineEditor = forwardRef<
  InlineMessageEditorHandle,
  InlineMessageEditorProps
>(function StubInlineEditor(props, ref) {
  lastProps = props;
  const field = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState(props.value);
  const [loaded, setLoaded] = useState({
    key: props.resetKey ?? 0,
    text: props.value,
  });
  // A reload, in the render that brings the new key.
  if ((props.resetKey ?? 0) !== loaded.key) {
    setLoaded({ key: props.resetKey ?? 0, text: props.value });
    setText(props.value);
  }
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    closeMentionList: () => {
      const was = stubMentionList.open;
      stubMentionList.open = false;
      return was;
    },
  }));
  return (
    <textarea
      ref={field}
      aria-label={props.ariaLabel ?? "Edit message"}
      placeholder={props.placeholder}
      autoFocus={props.autoFocus ?? true}
      data-chips={props.chips ? "passed" : "missing"}
      disabled={props.disabled}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        props.onChange(
          next,
          STUB_PICKS.filter(
            (pick) =>
              next.includes(`@${pick.label}`) &&
              !loaded.text.includes(`@${pick.label}`),
          ),
        );
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          props.onSave();
        } else if (event.key === "Escape") {
          event.preventDefault();
          props.onCancel();
        }
      }}
    />
  );
});
