"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import { PluginKey } from "@tiptap/pm/state";
import type { MentionChipTest, MentionPick } from "@repo/validation";
import { cn } from "@/lib/utils";
import { FOCUS_RING } from "@/components/ui/focus";
import {
  buildEditDoc,
  chatMentionExtension,
  closeMentionList,
  chatTaskMentionExtension,
  chatText,
  chatTextKit,
  editorMentionPicks,
  createKeymap,
  pasteAsLines,
  useMentionSourceRefs,
} from "./chat-editor";

export interface InlineMessageEditorHandle {
  focus: () => void;
  /**
   * Close the `@` list if it is open, saying whether it was (#6525): for a
   * modal host, which hears Escape before the editor does.
   */
  closeMentionList: () => boolean;
}

export interface InlineMessageEditorProps {
  /** The message as the server holds it. */
  value: string;
  /**
   * Which of its `@`-tokens are chips in the row (`useMentionChips`): those
   * open as chips here too, so pressing Edit changes nothing on screen.
   */
  chips?: MentionChipTest | ((token: string) => boolean);
  /**
   * Bumped by the parent to load `value` again: a newer copy of the message
   * arriving before the member has typed anything.
   */
  resetKey?: number;
  disabled?: boolean;
  /** `picks`: the members the `@` list put in the text (#3835). */
  onChange: (text: string, picks: MentionPick[]) => void;
  /** Enter. Shift+Enter is a line break. */
  onSave: () => void;
  /** Escape. */
  onCancel: () => void;
  className?: string;
  /** Its accessible name; "Edit message" by default. */
  ariaLabel?: string;
  /** Shown while it is empty, as the composer's is. */
  placeholder?: string;
  /** Takes focus when it mounts (the default), with the caret at the end. */
  autoFocus?: boolean;
  /**
   * The channel the text is for, so the `@` list offers only who can read it
   * (#6783). Required, so no editor falls back to the whole chapter by
   * leaving it out; `null` (a forward with no conversation picked yet) offers
   * the chapter.
   */
  channelId: string | null;
  /**
   * A selector for the modal it sits in, where the `@` list mounts
   * (`chatMentionExtension`'s `container`, #6525).
   */
  mentionContainer?: string;
}

/**
 * The editor a message turns into when its author presses Edit (#2236).
 *
 * The composer's editor, minus everything an edit doesn't want (drafts, the
 * outbox, the slash palette, attachments): the same Tiptap mention extension,
 * so `@` opens the same member-and-role list and a pick inserts the same chip,
 * and every mention already in the message opens as that chip rather than
 * raw `@Name` text. It used to be a plain textarea, so an edit dropped every
 * chip, offered no list, and a tester adding a mention by hand wrote
 * `@shawn` (tester report 2026-11-11). Discord edits in the same rich box it
 * composes in.
 *
 * What it sends is still plain text (`chatText`): mentions resolve server-side
 * from the `@token` body, with the members picked here riding beside it
 * (`editorMentionPicks`, #3835).
 */
export const InlineMessageEditor = forwardRef<
  InlineMessageEditorHandle,
  InlineMessageEditorProps
>(function InlineMessageEditor(
  {
    value,
    chips,
    resetKey = 0,
    disabled,
    onChange,
    onSave,
    onCancel,
    className,
    ariaLabel = "Edit message",
    placeholder,
    autoFocus = true,
    channelId,
    mentionContainer,
  },
  ref,
) {
  const { rosterRef, rolesRef } = useMentionSourceRefs(channelId);
  const [mentionKey] = useState(() => new PluginKey("inline-edit-mention"));
  const onChangeRef = useRef(onChange);
  const keysRef = useRef<{ Enter?: () => void; Escape?: () => void }>({});
  useEffect(() => {
    onChangeRef.current = onChange;
    keysRef.current = { Enter: onSave, Escape: onCancel };
  });

  const editor = useEditor({
    extensions: [
      chatTextKit(),
      chatMentionExtension(rosterRef, rolesRef, {
        onlyOnceTyped: true,
        container: mentionContainer,
        pluginKey: mentionKey,
      }),
      ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
      // A task the message mentions opens as its chip (#6485), so Edit changes
      // nothing on screen; the `+` search is the composer's.
      chatTaskMentionExtension(),
      createKeymap("inline-edit-keys", keysRef),
    ],
    content: buildEditDoc(value, chips),
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      clipboardTextParser: (text, _context, _plain, view) =>
        pasteAsLines(text, view),
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": ariaLabel,
        class: cn(
          // Draws the placeholder (`globals.css`).
          "chat-composer-editor",
          // The §4 multi-line input (`ui/textarea.tsx`: its fill, hairline,
          // radius, touch padding and `FOCUS_RING`) at the body column's
          // width, growing with the draft up to `max-h-40`, with the body's
          // 16 / 25 type so the draft wraps where the message did.
          "min-h-[60px] max-h-40 w-full overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-control-edge bg-surface-1 px-3 py-2 pointer-coarse:px-3.5 pointer-coarse:py-3 text-base leading-[25px] text-foreground caret-primary transition-colors",
          FOCUS_RING,
          className,
        ),
      },
    },
    onUpdate({ editor: current }) {
      onChangeRef.current(chatText(current), editorMentionPicks(current));
    },
    immediatelyRender: false,
  });

  // A newer copy of the message, loaded while the member hasn't typed.
  const loadedKey = useRef(resetKey);
  useEffect(() => {
    if (!editor || loadedKey.current === resetKey) return;
    loadedKey.current = resetKey;
    editor.commands.setContent(buildEditDoc(value, chips), {
      emitUpdate: false,
    });
  }, [editor, resetKey, value, chips]);

  useEffect(() => {
    // No update event: one would read as the member typing, mark the edit
    // dirty, and stop a newer copy of the message from loading.
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  useImperativeHandle(
    ref,
    // Back where the member left off (after a failed save, say), not at the
    // end: ProseMirror keeps the selection while the field is blurred.
    () => ({
      focus: () => editor?.commands.focus(),
      closeMentionList: () => closeMentionList(editor, mentionKey),
    }),
    [editor, mentionKey],
  );

  return <EditorContent editor={editor} />;
});
