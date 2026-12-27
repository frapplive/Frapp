import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ROLE_PREVIEW_WORDS } from "@repo/validation";
import { rolePreviewStore, useRolePreview } from "@/lib/role-preview-store";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * While an officer views the app as one of the chapter's roles (#4072,
 * #7552): "Viewing as Brothers · Changes are off until you exit", with
 * Exit preview, over every new screen, so the way out is never behind a
 * door the role lacks. The phone's form of web's Role preview bar
 * (`apps/web/frapp/shell/shell-notices.tsx`), in the same words
 * (`ROLE_PREVIEW_WORDS`), drawn over every screen by the shell's status
 * layer (`./status-marks.tsx`). No dismiss: Exit preview is the one way out, and
 * it goes back to the role's screen the preview began on.
 */
export function RolePreviewBar() {
  const router = useRouter();
  const preview = useRolePreview();
  if (!preview) return null;
  const title = ROLE_PREVIEW_WORDS.viewingAs(preview.roleName);
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={`${title}. ${ROLE_PREVIEW_WORDS.previewLine}`}
      style={styles.bar}
    >
      <Symbol name="viewAs" size="small" tint={color.textMuted} />
      <Text style={styles.words} numberOfLines={2}>
        <Text style={styles.title}>{title}</Text>
        {` · ${ROLE_PREVIEW_WORDS.previewLine}`}
      </Text>
      <Button
        size="small"
        label={ROLE_PREVIEW_WORDS.exitPreview}
        onPress={() => {
          rolePreviewStore.stop();
          router.push(preview.returnTo);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    maxWidth: "100%",
    minHeight: size.controlLarge,
    paddingLeft: space[3],
    paddingRight: space[1],
    paddingVertical: space[1],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
  },
  words: { ...text("small"), color: color.textMuted, flexShrink: 1 },
  title: { ...text("small", "semibold"), color: color.text },
});
