"use client";

import { useEffect, useRef, useState } from "react";
import { timing } from "@repo/theme/tokens";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { writeClipboard } from "./copy";
import { IconButton } from "./icon-button";
import { S } from "./symbol";
import { toast } from "./toast";

/**
 * Copies one value beside where it shows (a member's email or phone
 * number, R8Member; Paul, 2026-12-03: "I'd love if I could copy the email
 * here"). The copy symbol turns into a check for two seconds and a screen
 * reader hears "Copied"; a clipboard that refuses says so in a toast with
 * how to do it by hand. An icon says Copy, so it carries no word (rulebook
 * § 4).
 */
export function CopyButton({
  value,
  label,
  word,
  track,
  failed,
}: {
  value: string;
  /** "Copy email". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /** The word on hover, when `label` names its thing too (`IconButton`). */
  word?: string;
  /** The toast's line when the clipboard refuses. */
  failed: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = () => {
    void (async () => {
      try {
        await writeClipboard(value, track ?? word ?? label);
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), timing.copiedShown);
      } catch {
        toast({ line: failed, track: "copy-button: failed" });
      }
    })();
  };
  return (
    <>
      <IconButton
        size="small"
        label={copied ? MEMBER_CONTACT_COPY.copied : label}
        word={copied ? undefined : word}
        track={track ?? word ?? label}
        onClick={copy}
      >
        {copied ? (
          <S.check aria-hidden="true" />
        ) : (
          <S.copy aria-hidden="true" />
        )}
      </IconButton>
      <span role="status" className="fr:sr-only">
        {copied ? MEMBER_CONTACT_COPY.copied : ""}
      </span>
    </>
  );
}
