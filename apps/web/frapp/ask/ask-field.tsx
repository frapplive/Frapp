"use client";

import { useId, useState, type RefObject } from "react";
import {
  ASK_COPY,
  ASK_QUESTION_MAX_LENGTH,
  type AskAttachedKind,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { SendButton } from "../ui/send-button";
import {
  AskAttachedChips,
  AskAttachPicker,
  AskAttachPlus,
  type AskAttachments,
} from "./ask-attach";

/**
 * Frapp Intelligence's one field (R11Start, R11Answer): a question or a
 * request, typed in one place. On the start view it is the tall box under
 * the greeting, Send under the words at its end (no mark since Paul,
 * 2026-12-19: "get this star out"); under a
 * conversation it is one row pinned under the thread, as every chat's is.
 * It grows with what is typed, up to the field's tallest (its owner calls
 * `growField` from `ui/grow-field`, since the owner holds the ref). Enter sends;
 * Shift and Enter is a new line.
 *
 * Send is greyed with its reason while it can't send (`unmet`): a question
 * still being answered, or an allowance used (R15Ask: "Send is greyed").
 *
 * Its plus attaches chats, events and tasks (Paul, 2026-12-19), which sit
 * as chips at the top of the box with the record the page beside opened it
 * on (`useAskAttachments`); the plus leads the foot of the start box and
 * the one row, as the chat composer's does.
 *
 * Under the box, one muted line says answers can be wrong (#7739), in both
 * layouts. Its owner's field block spaces the two.
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  unmet,
  tall,
  attach,
  attachKinds,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** The start view's box. */
  tall: boolean;
  /** What goes with the question, and the plus that adds to it. */
  attach: AskAttachments;
  /** What the plus offers (`useAskAttachKinds`). */
  attachKinds: readonly AskAttachedKind[];
}) {
  const reasonId = useId();
  const [picking, setPicking] = useState<AskAttachedKind | null>(null);
  const blocked = unmet !== null || value.trim().length === 0;

  const send = (
    <SendButton
      label={ASK_COPY.send}
      blocked={blocked}
      reason={unmet}
      reasonId={reasonId}
      onClick={() => {
        if (!blocked) onSend();
      }}
    />
  );
  const words = (
    <textarea
      ref={field}
      data-grows
      rows={tall ? 2 : 1}
      value={value}
      maxLength={ASK_QUESTION_MAX_LENGTH}
      placeholder={ASK_COPY.placeholder}
      aria-label={ASK_COPY.placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          !event.shiftKey &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          if (!blocked) onSend();
        }
      }}
      className={cn(
        "fr:min-w-0 fr:resize-none fr:border-0 fr:bg-transparent fr:py-1.5 fr:text-body fr:text-text fr:outline-none fr:placeholder:truncate fr:placeholder:text-text-faint",
        // The start box stacks its words over Send, so the words take the
        // box's whole width from its top-left corner and grow downward.
        // Centring them (as the one-row field centres its line beside Send)
        // shrank them to the textarea's own narrow default width in the
        // middle of the box.
        tall
          ? "fr:block fr:w-full fr:max-h-field-area-tall"
          : "fr:max-h-field-area fr:flex-1 fr:self-center",
      )}
    />
  );
  const plus = (
    <AskAttachPlus
      kinds={attachKinds}
      full={attach.full}
      onChoose={setPicking}
    />
  );
  const chips = (
    <AskAttachedChips chips={attach.chips} onRemove={attach.remove} />
  );
  const box = (
    <div
      className={cn(
        "fr:flex fr:flex-col fr:border fr:border-field-edge fr:bg-fill-field fr:focus-within:border-control-mark",
        tall
          ? "fr:gap-1 fr:rounded-group fr:px-4 fr:pt-2.5 fr:pb-2"
          : "fr:min-h-composer fr:justify-end fr:gap-1.5 fr:rounded-composer fr:p-1.5",
      )}
    >
      {tall ? (
        <>
          {chips}
          {words}
          <div className="fr:flex fr:items-center fr:justify-between">
            {plus}
            {send}
          </div>
        </>
      ) : (
        <>
          {attach.chips.length > 0 ? (
            <div className="fr:px-1.5 fr:pt-1">{chips}</div>
          ) : null}
          <div className="fr:flex fr:items-end fr:gap-2.5">
            {plus}
            {words}
            {send}
          </div>
        </>
      )}
      <span id={reasonId} hidden>
        {unmet}
      </span>
    </div>
  );
  return (
    <>
      <AskAttachPicker
        anchor={box}
        kind={picking}
        attach={attach}
        onClose={() => {
          setPicking(null);
          field.current?.focus();
        }}
      />
      <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
        {ASK_COPY.disclaimer}
      </p>
    </>
  );
}
