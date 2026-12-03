import {
  forwardRef,
  useEffect,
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
 * A stand-in for the chat's own editor (`InlineMessageEditor`), which draws no
 * document in jsdom (see `inline-message-editor.spec`): a textbox that keeps
 * the editor's contract. It loads `value` on mount and again whenever
 * `resetKey` changes, Enter is `onSave` and Shift+Enter a line break, Escape
 * is `onCancel` and taken (as Tiptap's keymap takes it), and an `@` name from
 * `STUB_PICKS` reads as a pick from the `@` list. A name in the loaded text
 * is no pick, as a chip `buildEditDoc` loads carries no member id.
 *
 * Usage, in a spec whose component imports the editor:
 *
 * ```ts
 * vi.mock("./inline-message-editor", async () => ({
 *   InlineMessageEditor: (await import("@/tests/inline-editor-stub"))
 *     .StubInlineEditor,
 * }));
 * ```
 *
 * `lastStubEditorProps()` is the props of the stub drawn last.
 */
export const STUB_PICKS: readonly MentionPick[] = [
  { user_id: "22222222-2222-4222-8222-222222222222", label: "Alice Chen" },
];

let lastProps: InlineMessageEditorProps | null = null;

export function lastStubEditorProps(): InlineMessageEditorProps | null {
  return lastProps;
}

export const StubInlineEditor = forwardRef<
  InlineMessageEditorHandle,
  InlineMessageEditorProps
>(function StubInlineEditor(props, ref) {
  lastProps = props;
  const [text, setText] = useState(props.value);
  const loadedText = useRef(props.value);
  const loadedKey = useRef(props.resetKey ?? 0);
  useEffect(() => {
    const key = props.resetKey ?? 0;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    loadedText.current = props.value;
    setText(props.value);
  }, [props.resetKey, props.value]);
  useImperativeHandle(ref, () => ({
    focus: () => {},
    closeMentionList: () => false,
  }));
  return (
    <textarea
      aria-label={props.ariaLabel ?? "Edit message"}
      placeholder={props.placeholder}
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
              !loadedText.current.includes(`@${pick.label}`),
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
