"use client";

import { ArrowUp, Sparkle } from "lucide-react";
import { useId, type RefObject } from "react";
import { ASK_COPY, ASK_QUESTION_MAX_LENGTH } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";

/**
 * Frapp Intelligence's one field (R11Start, R11Answer): a question or a
 * request, typed in one place. On the start view it is the tall box under
 * the greeting, its spark and Send on a row under the words; under a
 * conversation it is one row pinned under the thread, as every chat's is.
 * It grows with what is typed, up to the field's tallest (its owner calls
 * `growField` from `ui/grow-field`, since the owner holds the ref). Enter sends;
 * Shift and Enter is a new line.
 *
 * Send is greyed with its reason while it can't send (`unmet`): a question
 * still being answered, or an allowance used (R15Ask: "Send is greyed").
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  unmet,
  tall,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** The start view's box. */
  tall: boolean;
}) {
  const reasonId = useId();
  const blocked = unmet !== null || value.trim().length === 0;

  const send = (
    <HoverWord word={unmet} steady>
      <button
        type="button"
        aria-label={ASK_COPY.send}
        aria-disabled={blocked}
        aria-describedby={unmet ? reasonId : undefined}
        onClick={() => {
          if (!blocked) onSend();
        }}
        className={cn(
          "fr:grid fr:size-control fr:shrink-0 fr:place-items-center fr:rounded-button fr:border-0 fr:p-0",
          blocked
            ? "fr:cursor-default fr:bg-fill-active fr:text-text-off"
            : "fr:cursor-pointer fr:bg-main-button fr:text-on-main-button fr:hover:bg-main-button-hover",
          FOCUS_CLASS,
        )}
      >
        <ArrowUp aria-hidden="true" className="fr:size-icon-small" />
      </button>
    </HoverWord>
  );
  const spark = (
    <Sparkle
      aria-hidden="true"
      className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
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
        // The start box stacks its words over the spark and Send, so the
        // words take the box's whole width from its top-left corner and grow
        // downward. Centring them (as the one-row field centres its line
        // between the spark and Send) shrank them to the textarea's own
        // narrow default width in the middle of the box.
        tall
          ? "fr:block fr:w-full fr:max-h-field-area-tall"
          : "fr:max-h-field-area fr:flex-1 fr:self-center",
      )}
    />
  );
  return (
    <div
      className={cn(
        "fr:border fr:border-field-edge fr:bg-fill-field fr:focus-within:border-control-mark",
        tall
          ? "fr:flex fr:flex-col fr:gap-1 fr:rounded-group fr:px-4 fr:pt-2.5 fr:pb-2"
          : "fr:flex fr:min-h-composer fr:items-end fr:gap-2.5 fr:rounded-composer fr:py-1.5 fr:pr-1.5 fr:pl-5",
      )}
    >
      {tall ? (
        <>
          {words}
          <div className="fr:flex fr:items-center fr:justify-between">
            {spark}
            {send}
          </div>
        </>
      ) : (
        <>
          <span className="fr:flex fr:h-control fr:items-center">{spark}</span>
          {words}
          {send}
        </>
      )}
      <span id={reasonId} hidden>
        {unmet}
      </span>
    </div>
  );
}
