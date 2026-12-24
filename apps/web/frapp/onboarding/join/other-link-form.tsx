"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RecordStartStep } from "@repo/hooks";
import {
  extractInviteToken,
  FIND_CHAPTER_WORDS,
  JOIN_WORDS,
} from "@repo/validation";
import { JOIN_PATH } from "../../routes";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";

/**
 * Paste a link: another invite opened right here. It only opens the link,
 * so it works signed out too; the invite does the rest. A pasted raw token
 * or a whole join link both work (`extractInviteToken`).
 *
 * On a page it is the field over its one wide button. In a dialog (Find
 * your chapter's Paste an invite link, #8311) pass `onClose`: the field is
 * the dialog's size and the buttons are a dialog's, Close then Open, compact
 * at the trailing edge.
 *
 * With `record` it is a way in on the start funnel (#8874), which hears that
 * a link was opened, or refused as not an invite, and never the link.
 */
export function OtherLinkForm({
  autoFocus = false,
  onClose,
  record,
  hasChapter,
}: {
  autoFocus?: boolean;
  /** In a dialog: closes it. */
  onClose?: () => void;
  record?: RecordStartStep;
  hasChapter?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const token = extractInviteToken(value);
        if (!token) {
          setError(JOIN_WORDS.pasteWrong);
          record?.({
            step: "choose-way-in",
            outcome: "failed",
            reason: "wrong_link",
            has_chapter: hasChapter,
          });
          return;
        }
        record?.({
          step: "choose-way-in",
          outcome: "finished",
          way: "paste-link",
          has_chapter: hasChapter,
        });
        router.replace(`${JOIN_PATH}?token=${encodeURIComponent(token)}`);
      }}
    >
      <Field label={JOIN_WORDS.pasteLabel} error={error}>
        <TextField
          size={onClose ? "base" : "large"}
          value={value}
          autoFocus={autoFocus}
          placeholder={JOIN_WORDS.pastePlaceholder}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
        />
      </Field>
      {onClose ? (
        <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
          <Button size="small" onClick={onClose}>
            {FIND_CHAPTER_WORDS.close}
          </Button>
          <Button type="submit" size="small" variant="main">
            {JOIN_WORDS.pasteOpen}
          </Button>
        </div>
      ) : (
        <Button type="submit" variant="main" className="fr:w-full">
          {JOIN_WORDS.pasteOpen}
        </Button>
      )}
    </form>
  );
}
