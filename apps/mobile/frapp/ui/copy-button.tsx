import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { timing } from "@repo/theme/tokens";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { IconButton } from "./button";
import { writeClipboard } from "./copy";
import { toast } from "./toast";

/**
 * Copies one value beside where it shows (a member's email or phone number,
 * R8Phones' member page; Paul, 2026-12-03: "I'd love if I could copy the
 * email here"). Web's `ui/copy-button.tsx` on the phone: the copy symbol
 * turns into a check for two seconds and a screen reader hears "Copied"; a
 * clipboard that refuses says so in a toast with how to do it by hand. An
 * icon says Copy, so it carries no word (rulebook § 4).
 */
export function CopyButton({
  value,
  label,
  track,
  failed,
}: {
  value: string;
  /** "Copy email". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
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
    writeClipboard(value, track ?? "Copy value").then(
      () => {
        setCopied(true);
        AccessibilityInfo.announceForAccessibility?.(
          MEMBER_CONTACT_COPY.copied,
        );
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), timing.copiedShown);
      },
      () => toast({ line: failed, track: "copy-button: failed" }),
    );
  };
  return (
    <IconButton
      size="base"
      symbol={copied ? "check" : "copy"}
      label={copied ? MEMBER_CONTACT_COPY.copied : label}
      track={track ?? label}
      onPress={copy}
    />
  );
}
