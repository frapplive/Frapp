"use client";

import { Check, Copy } from "lucide-react";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { IconButton } from "@/components/ui/icon-button";
import { useCopyToClipboard } from "@/lib/hooks/use-copy-to-clipboard";

/**
 * The copy glyph after a profile's Email or Phone value (Paul, 2026-12-03).
 * Always drawn, never on hover only (rulebook § Every row with actions), in
 * the muted text tone so it doesn't outshine the value. Pressed, it turns
 * into a check for two seconds and says "Copied"; the phone's twin is
 * `apps/mobile/components/directory/copy-contact-button.tsx`.
 */
export function CopyContactButton({
  kind,
  value,
}: {
  kind: "email" | "phone";
  /** What lands on the clipboard: the value as the row shows it. */
  value: string;
}) {
  const { copied, copy } = useCopyToClipboard(
    kind === "email"
      ? MEMBER_CONTACT_COPY.copyEmailFailed
      : MEMBER_CONTACT_COPY.copyPhoneFailed,
  );
  const label = copied
    ? MEMBER_CONTACT_COPY.copied
    : kind === "email"
      ? MEMBER_CONTACT_COPY.copyEmail
      : MEMBER_CONTACT_COPY.copyPhone;
  return (
    <IconButton
      label={label}
      // Pulled into the line's height, so the row is as tall as its
      // neighbours that carry no button: 28px to a mouse, and the 44px a
      // finger gets pulled in further.
      className="-my-1.5 ml-1 h-7 w-7 align-middle text-muted-foreground hover:text-foreground pointer-coarse:-my-3"
      onClick={() => void copy(value)}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span className="sr-only" aria-live="polite">
        {copied ? MEMBER_CONTACT_COPY.copied : ""}
      </span>
    </IconButton>
  );
}
