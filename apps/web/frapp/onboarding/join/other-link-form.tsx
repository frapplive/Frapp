"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RecordStartStep } from "@repo/hooks";
import { extractInviteToken, JOIN_WORDS } from "@repo/validation";
import { JOIN_PATH } from "../../routes";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";

/**
 * Paste a link: another invite opened right here. It only opens the link,
 * so it works signed out too; the invite does the rest. A pasted raw token
 * or a whole join link both work (`extractInviteToken`). Each new
 * `focusRequest` puts the cursor back in the field, for a page whose other
 * rows lead here while it's already open.
 *
 * With `record` it is a way in on the start funnel (#8874), which hears that
 * a link was opened, or refused as not an invite, and never the link.
 */
export function OtherLinkForm({
  autoFocus = false,
  focusRequest = 0,
  record,
  hasChapter,
}: {
  autoFocus?: boolean;
  focusRequest?: number;
  record?: RecordStartStep;
  hasChapter?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusRequest > 0) field.current?.focus();
  }, [focusRequest]);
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
          ref={field}
          value={value}
          autoFocus={autoFocus}
          placeholder={JOIN_WORDS.pastePlaceholder}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <Button type="submit" variant="main" className="fr:w-full">
        {JOIN_WORDS.pasteOpen}
      </Button>
    </form>
  );
}
