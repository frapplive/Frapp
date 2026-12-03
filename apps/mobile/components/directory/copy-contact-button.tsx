import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { CheckGlyph, CopyGlyph } from "@/components/control-glyphs";
import { IconButton } from "@/components/icon-button";
import { useFrappTheme } from "@/lib/theme";
import { useCopyToClipboard } from "@/lib/use-copy-to-clipboard";

/** Smaller than a header's 20pt, as the copy under an Ask answer is. */
const GLYPH_SIZE = 16;

type ContactKind = "email" | "phone";

/**
 * Copying one profile value (Paul, 2026-12-03): what the glyph and the row's
 * screen-reader action share. "Copied" is said and shown for two seconds; a
 * refused clipboard says how to copy by hand, in web's words.
 */
export function useContactCopy(kind: ContactKind) {
  return useCopyToClipboard(
    MEMBER_CONTACT_COPY.copied,
    kind === "email"
      ? MEMBER_CONTACT_COPY.copyEmailFailed
      : MEMBER_CONTACT_COPY.copyPhoneFailed,
  );
}

/** The row's spoken name for the copy, offered as a named action. */
export function copyContactLabel(kind: ContactKind): string {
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
  kind: ContactKind;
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
