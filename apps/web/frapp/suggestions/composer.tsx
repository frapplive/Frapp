"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { useSuggestionComment } from "@repo/hooks/use-suggestions";
import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { growField } from "@repo/ui/web/grow-field";
import { SendButton } from "../ui/send-button";
import { tellAs } from "@repo/ui/web/toast";
import { FrappFace } from "./parts";

/**
 * The box at the foot of a suggestion: a comment every chapter reads, or
 * for Frapp's team, Frapp's own answer, edged in gold under its mark.
 * Enter sends, Shift and Enter is a new line, as every box in Frapp does.
 */
export function SuggestionComposer({
  id,
  asFrapp,
}: {
  id: string;
  asFrapp: boolean;
}) {
  const reasonId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const comment = useSuggestionComment({
    id,
    asFrapp,
    tell: tellAs("suggestions: comment"),
  });
  const placeholder = asFrapp ? WORDS.answer : WORDS.comment;
  const blocked = comment.reason !== null || comment.pending;
  useLayoutEffect(() => growField(field.current), [comment.text]);
  return (
    <div className="fr:shrink-0 fr:px-3 fr:pt-2 fr:pb-3">
      <div
        className={cn(
          "fr:flex fr:min-h-composer fr:items-end fr:gap-2.5 fr:rounded-composer fr:border fr:bg-fill-field fr:p-1.5",
          asFrapp
            ? "fr:border-house-gold-line fr:pl-2.5 fr:focus-within:border-house-gold"
            : "fr:border-field-edge fr:pl-4 fr:focus-within:border-control-mark",
        )}
      >
        {asFrapp ? (
          <span className="fr:flex fr:h-control fr:items-center">
            <FrappFace size="base" />
          </span>
        ) : null}
        <textarea
          ref={field}
          data-grows
          rows={1}
          value={comment.text}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => comment.setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              comment.send();
            }
          }}
          className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:self-center fr:border-0 fr:bg-transparent fr:p-0 fr:py-1.5 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:truncate fr:placeholder:text-text-faint"
        />
        <SendButton
          label={WORDS.send}
          track={asFrapp ? "Send answer" : "Send comment"}
          blocked={blocked}
          reason={comment.reason}
          reasonId={reasonId}
          onClick={comment.send}
        />
        <span id={reasonId} hidden>
          {comment.reason}
        </span>
      </div>
    </div>
  );
}
