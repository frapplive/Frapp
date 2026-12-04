import { ActivityIndicator, StyleSheet, Text } from "react-native";
import type { SignetTokens } from "@repo/theme/signet";
import { DownloadGlyph } from "@/components/control-glyphs";
import {
  VIEWER_CONTROL_COLOR,
  VIEWER_COUNTER_COLOR,
  VIEWER_GLYPH_SIZE,
} from "@/components/chat/viewer-glyphs";
import { PhotoPagerButton } from "@/components/photo-pager";
import { CAMERA_ROLL_NAME } from "@/lib/save-photos";
import type { SaveState } from "@/lib/use-save-photos";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * The photo pager's Save (`lib/save-photos.ts`): a download arrow in the top
 * bar beside the close, icon only like chat's Share, as WhatsApp and Google
 * Photos put Save in the viewer's top bar. A spinner while it saves.
 */
export function SavePhotoButton({
  saving,
  onPress,
}: {
  saving: boolean;
  onPress: () => void;
}) {
  return (
    <PhotoPagerButton
      label={`Save to ${CAMERA_ROLL_NAME}`}
      busy={saving}
      onPress={onPress}
    >
      {saving ? (
        <ActivityIndicator size="small" color={VIEWER_CONTROL_COLOR} />
      ) : (
        <DownloadGlyph color={VIEWER_CONTROL_COLOR} size={VIEWER_GLYPH_SIZE} />
      )}
    </PhotoPagerButton>
  );
}

/**
 * The line a save leaves under the photo: "Saved to Photos" quiet, a failure
 * in the destructive colour. Nothing while it saves; the button's spinner is
 * that state.
 */
export function SavePhotoNote({ state }: { state: SaveState | null }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  if (!state?.message) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={state.status === "failed" ? styles.failed : styles.saved}
    >
      {state.message}
    </Text>
  );
}

function createStyles(tokens: SignetTokens) {
  const line = {
    ...typeRole(tokens.typography.role.caption),
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.xs,
    textAlign: "center" as const,
  };
  return StyleSheet.create({
    saved: { ...line, color: VIEWER_COUNTER_COLOR },
    failed: { ...line, color: tokens.color.semantic.destructive },
  });
}
