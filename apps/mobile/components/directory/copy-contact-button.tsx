import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import * as Clipboard from "expo-clipboard";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { CheckGlyph, CopyGlyph } from "@/components/control-glyphs";
import { IconButton } from "@/components/icon-button";
import { selectionHaptic } from "@/lib/haptics";
import { useFrappTheme } from "@/lib/theme";

/** How long the glyph reads "Copied" before it goes back: web's `COPIED_RESET_MS`. */
const COPIED_RESET_MS = 2000;

/** Smaller than a header's 20pt, as the copy under an Ask answer is. */
const GLYPH_SIZE = 16;

/**
 * Copying one profile value: what the glyph and the row's screen-reader
 * action share. A copy ticks a selection haptic, says "Copied" to a screen
 * reader and reads `copied` for two seconds; a refused clipboard copies
 * nothing and leaves `copied` as it was.
 */
export function useContactCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = (value: string) => {
    void Clipboard.setStringAsync(value).then(
      () => {
        if (!mounted.current) return;
        selectionHaptic();
        AccessibilityInfo.announceForAccessibility(MEMBER_CONTACT_COPY.copied);
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = null;
          setCopied(false);
        }, COPIED_RESET_MS);
      },
      () => undefined,
    );
  };
  return { copied, copy };
}

/** The row's spoken name for the copy, offered as a named action. */
export function copyContactLabel(kind: "email" | "phone"): string {
  return kind === "email"
    ? MEMBER_CONTACT_COPY.copyEmail
    : MEMBER_CONTACT_COPY.copyPhone;
}

/**
 * The copy glyph after a profile's Email or Phone value (Paul, 2026-12-03),
 * web's `CopyContactButton` on the phone: a copy glyph in the muted tone that
 * turns into a check for two seconds. The row it sits on is one element to a
 * screen reader, so the row also offers the copy as a named action
 * ({@link copyContactLabel}).
 */
export function CopyContactButton({
  kind,
  copied,
  onPress,
}: {
  kind: "email" | "phone";
  copied: boolean;
  onPress: () => void;
}) {
  const { tokens } = useFrappTheme();
  const color = tokens.color.text.mutedForeground;
  return (
    <IconButton
      label={copied ? MEMBER_CONTACT_COPY.copied : copyContactLabel(kind)}
      onPress={onPress}
    >
      {copied ? (
        <CheckGlyph color={color} size={GLYPH_SIZE} />
      ) : (
        <CopyGlyph color={color} size={GLYPH_SIZE} />
      )}
    </IconButton>
  );
}
