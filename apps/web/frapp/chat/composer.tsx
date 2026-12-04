"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { ArrowUp, Check, Smile, X } from "lucide-react";
import { getSlashCommand, parseSlashInput } from "@repo/chat-core/integrations";
import { askMentionQuestion, COMPOSER_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { EmojiPicker } from "./emoji-picker";

/**
 * The composer (R6Composer, R15Messages): one row that grows with what is
 * written, an emoji button, and a round send that stays grey, and says why,
 * while there is nothing to send. Enter sends, Shift+Enter starts a new
 * line, and Escape stops replying or editing.
 *
 * Over it, a strip says what the next send does: answer a message (its
 * sender and words), or change your own (with a check to save). Your draft
 * is kept per conversation while you edit, and comes back after.
 *
 * Not here yet, each with its slice of #6450: the plus with photos, files
 * and cards, the `@` list, and links with `+`. A slash command or a question
 * for Frapp is held with a line saying so, never posted as words.
 */
export type ComposerTarget =
  | { kind: "reply"; messageId: string; name: string; text: string }
  | { kind: "edit"; messageId: string; text: string };

export function Composer({
  placeholder,
  draft,
  onDraftChange,
  target,
  onCancelTarget,
  onSend,
  onSaveEdit,
  onTyping,
  className = "fr:px-pane-pad fr:pt-3.5 fr:pb-5",
  hold = null,
  needs = null,
  takesFocus = true,
  busy = false,
}: {
  placeholder: string;
  draft: string;
  onDraftChange: (text: string) => void;
  target: ComposerTarget | null;
  onCancelTarget: () => void;
  /**
   * Sends a new message, or a reply to `target`. Answering `false` says the
   * words weren't taken, and the box keeps them.
   */
  onSend: (text: string) => void | false;
  /** Saves the change to `target`'s message. Rejects to keep editing. */
  onSaveEdit: (messageId: string, text: string) => Promise<void>;
  onTyping: () => void;
  /** Its inset: the conversation's, or a thread's narrower one (R6Thread). */
  className?: string;
  /**
   * Why nothing can be sent right now, said under the box while it lasts:
   * a thread reply offline, which has no outbox to wait in.
   */
  hold?: string | null;
  /**
   * What a send still needs that the member can give (someone to send it
   * to, in a new message). Send is grey and says it under the pointer, and
   * a press says it under the box, as it does for an empty box.
   */
  needs?: string | null;
  /**
   * Whether the box takes the cursor as it appears. Not where something
   * comes before the words: who a new message is to.
   */
  takesFocus?: boolean;
  /**
   * The send is on its way and the box waits for it, dimmed in place with
   * its words still in it (P4.2): nothing can be written or sent meanwhile.
   */
  busy?: boolean;
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  const reasonId = useId();
  const [picking, setPicking] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  // Said under the box once Send was pressed without it, until it is met.
  const [needsSaid, setNeedsSaid] = useState(false);
  if (!needs && needsSaid) setNeedsSaid(false);
  const editing = target?.kind === "edit" ? target : null;
  // While editing, the field holds the message being changed; the draft
  // waits underneath.
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);
  // A message newly picked for editing fills the field with its words, set
  // while rendering, as React's "adjusting state when a prop changes" does.
  const editingId = editing?.messageId ?? null;
  const [filledFor, setFilledFor] = useState<string | null>(null);
  if (editingId !== filledFor) {
    setFilledFor(editingId);
    if (editing) setEditText(editing.text);
  }
  const text = editing ? editText : draft;
  const empty = text.trim().length === 0;
  // Send can't be pressed: held, nothing written, or an edit still saving.
  const blocked = Boolean(hold) || Boolean(needs) || empty || saving || busy;
  // What Send says on hover and to a screen reader while it can't be pressed.
  const reason = hold ?? needs ?? (empty ? COMPOSER_WORDS.nothingToSend : null);

  // A strip opening, or a conversation changing, puts the cursor in the box.
  const targetKey = target ? `${target.kind}:${target.messageId}` : "";
  useEffect(() => {
    if (takesFocus) field.current?.focus();
  }, [targetKey, takesFocus]);

  // Grows with its lines, up to its cap, then scrolls.
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }, [text]);

  const write = (next: string) => {
    setHeld(null);
    if (editing) setEditText(next);
    else {
      onDraftChange(next);
      if (next.trim()) onTyping();
    }
  };

  const submit = () => {
    // A press with nothing written says why nothing happened (#6678): the
    // word under the pointer alone never shows for a quick click.
    if (hold || busy) return;
    if (needs) {
      setHeld(null);
      setNeedsSaid(true);
      return;
    }
    if (empty) {
      setHeld(COMPOSER_WORDS.nothingToSend);
      return;
    }
    if (saving) return;
    if (editing) {
      setSaving(true);
      void onSaveEdit(editing.messageId, editText.trim())
        .then(() => onCancelTarget())
        .catch(() => undefined)
        .finally(() => setSaving(false));
      return;
    }
    const why = heldReason(text);
    if (why) {
      setHeld(why);
      return;
    }
    if (onSend(text.trim()) !== false) onDraftChange("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape" && target) {
      event.preventDefault();
      onCancelTarget();
    }
  };

  const insertEmoji = (emoji: string) => {
    const node = field.current;
    const start = node?.selectionStart ?? text.length;
    const end = node?.selectionEnd ?? text.length;
    write(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      node?.focus();
      node?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  return (
    <div className={cn("fr:shrink-0", className)}>
      {target ? (
        <div className="fr:mb-2 fr:flex fr:items-start fr:gap-2 fr:pl-4">
          <div className="fr:min-w-0 fr:flex-1 fr:border-l-2 fr:border-line-strong fr:pl-2">
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {target.kind === "reply" ? (
                <>
                  {COMPOSER_WORDS.replyingTo}{" "}
                  <span className="fr:font-semibold fr:text-text">
                    {target.name}
                  </span>
                </>
              ) : (
                COMPOSER_WORDS.editing
              )}
            </p>
            {target.kind === "reply" ? (
              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-faint">
                <EmojiText text={target.text} />
              </p>
            ) : null}
          </div>
          <IconButton
            label={
              target.kind === "reply"
                ? COMPOSER_WORDS.stopReplying
                : COMPOSER_WORDS.stopEditing
            }
            size="small"
            onClick={onCancelTarget}
          >
            <X aria-hidden="true" />
          </IconButton>
        </div>
      ) : null}
      <div className="fr:flex fr:min-h-composer fr:items-end fr:gap-2.5 fr:rounded-field fr:border fr:border-line-strong fr:bg-fill-field fr:py-1.5 fr:pr-1.5 fr:pl-5 fr:focus-within:border-control-edge">
        <textarea
          ref={field}
          rows={1}
          value={text}
          readOnly={busy}
          aria-busy={busy || undefined}
          aria-label={placeholder}
          placeholder={placeholder}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
            write(event.target.value)
          }
          onKeyDown={onKeyDown}
          className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:self-center fr:border-0 fr:bg-transparent fr:py-1.5 fr:text-body fr:text-text fr:outline-none fr:read-only:text-text-muted fr:placeholder:truncate fr:placeholder:text-text-faint"
        />
        <EmojiPicker
          open={picking}
          onOpenChange={setPicking}
          onPick={insertEmoji}
          trigger={
            <IconButton label={COMPOSER_WORDS.emoji}>
              <Smile aria-hidden="true" />
            </IconButton>
          }
        />
        <HoverWord word={reason}>
          <button
            type="button"
            aria-label={editing ? COMPOSER_WORDS.saveEdit : COMPOSER_WORDS.send}
            aria-disabled={blocked}
            aria-describedby={reason ? reasonId : undefined}
            onClick={submit}
            className={cn(
              "fr:grid fr:size-control fr:shrink-0 fr:place-items-center fr:rounded-button fr:border-0 fr:p-0",
              blocked
                ? "fr:cursor-default fr:bg-fill-active fr:text-text-off"
                : "fr:cursor-pointer fr:bg-main-button fr:text-on-main-button fr:hover:bg-main-button-hover",
              FOCUS_CLASS,
            )}
          >
            {editing ? (
              <Check aria-hidden="true" className="fr:size-icon-small" />
            ) : (
              <ArrowUp aria-hidden="true" className="fr:size-icon-small" />
            )}
          </button>
        </HoverWord>
        {/* Send's reason, read with it whether or not the word is showing. */}
        <span id={reasonId} hidden>
          {reason}
        </span>
      </div>
      {hold || (needs && needsSaid) || held ? (
        <p
          role="status"
          className="fr:m-0 fr:mt-2 fr:pl-5 fr:text-meta fr:text-text-muted"
        >
          {hold ?? (needs && needsSaid ? needs : held)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Why a send is held: a slash command, or a question for Frapp, which this
 * composer can't do yet. Never posted as words, since the channel would see
 * them as a message.
 */
export function heldReason(text: string): string | null {
  const parsed = parseSlashInput(text);
  if (
    parsed.isSlash &&
    parsed.command &&
    getSlashCommand(parsed.command)?.implemented
  ) {
    return COMPOSER_WORDS.notHereYet;
  }
  if (askMentionQuestion(text) !== null) return COMPOSER_WORDS.notHereYet;
  return null;
}

/** Said in place of the composer where the member can't post. */
export function ComposerClosed({ line }: { line: string }) {
  return (
    <p className="fr:m-0 fr:shrink-0 fr:px-pane-pad fr:pt-3.5 fr:pb-6 fr:text-center fr:text-meta fr:text-text-muted">
      {line}
    </p>
  );
}
