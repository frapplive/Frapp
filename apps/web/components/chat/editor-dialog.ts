"use client";

import { useId, useRef } from "react";
import type { InlineMessageEditorHandle } from "./inline-message-editor";

/**
 * What a modal needs to host the chat's own editor (#6525, #6532): Forward's
 * message and a scheduled message's edit. Spread `contentProps` on the
 * dialog's content, pass `editorRef` and `mentionContainer` to the editor.
 *
 * - The editor's `@` list mounts inside the dialog (`mentionContainer`, the
 *   editor's `chatMentionExtension` `container`), since the dialog blocks the
 *   pointer everywhere else and a click on a name would read as outside it.
 * - The dialog hears Escape before the editor, so with the `@` list open it
 *   closes the list itself and waits for the next Escape to close.
 *
 * A type-only import of the editor, so a dialog on every route doesn't load
 * Tiptap by using this (#5050).
 */
export function useEditorDialog() {
  const editorRef = useRef<InlineMessageEditorHandle>(null);
  const key = useId();
  return {
    editorRef,
    mentionContainer: `[data-editor-dialog="${key}"]`,
    contentProps: {
      "data-editor-dialog": key,
      onEscapeKeyDown: (event: KeyboardEvent) => {
        if (editorRef.current?.closeMentionList()) event.preventDefault();
      },
    },
  };
}
