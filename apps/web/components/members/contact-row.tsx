"use client";

import { Check, Copy } from "lucide-react";
import { formatPhone } from "@repo/formatting";
import { MEMBER_CONTACT_COPY, phoneHref } from "@repo/validation";
import { DetailRow } from "@/components/members/member-detail-rows";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/icon-button";
import { useCopyToClipboard } from "@/lib/hooks/use-copy-to-clipboard";

/**
 * The copy glyph after a profile's Email or Phone value (Paul, 2026-12-03).
 * Always drawn, never on hover only (rulebook § Every row with actions), in
 * the muted text tone so it doesn't outshine the value. Pressed, it turns
 * into a check for two seconds and says "Copied"; the phone's twin is
 * `ContactRow` in `apps/mobile/components/directory/contact-row.tsx`.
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

const CONTACT_LINK = cn(
  "rounded-sm underline-offset-2 hover:underline",
  FOCUS_RING_OFFSET,
);

/**
 * A member's Phone or Email row, the same wherever it is drawn: the member
 * sheet's contact list and the card under an Ask answer (Paul, 2026-12-03).
 * The number is a `tel:` link with Text beside it as an `sms:` link, the
 * address a `mailto:` link, and each ends in the copy glyph. Sits in a
 * {@link DETAIL_LIST}.
 */
export function ContactDetailRow({
  kind,
  name,
  value,
}: {
  kind: "email" | "phone";
  /** Whose it is, for Text's spoken name. */
  name: string;
  /** The email, or the phone number as stored. */
  value: string;
}) {
  if (kind === "email") {
    return (
      <DetailRow label="Email">
        <a href={`mailto:${value}`} className={CONTACT_LINK}>
          {value}
        </a>
        <CopyContactButton kind="email" value={value} />
      </DetailRow>
    );
  }
  const shown = formatPhone(value);
  const call = phoneHref(value, "call");
  const text = phoneHref(value, "text");
  return (
    <DetailRow label="Phone">
      {call ? (
        <a href={call} className={CONTACT_LINK}>
          {shown}
        </a>
      ) : (
        shown
      )}
      {text ? (
        <>
          {" · "}
          <a href={text} aria-label={`Text ${name}`} className={CONTACT_LINK}>
            Text
          </a>
        </>
      ) : null}
      <CopyContactButton kind="phone" value={shown} />
    </DetailRow>
  );
}
