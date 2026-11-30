import { useRef } from "react";
import { StyleSheet, Text } from "react-native";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  AUTOPLAY_GIFS_COPY,
  READ_RECEIPTS_COPY,
  useAutoplayGifsSetting,
  useReadReceiptsSetting,
  type useUserSettingSwitch,
} from "@repo/hooks";
import { chatDensityLabel } from "@repo/chat-core/density";
import { SignetTokens } from "@repo/theme/signet";
import {
  PERSONAL_SETTINGS_COPY,
  personalSettingsPageLabel,
} from "@repo/validation";
import { ListRow, ListSection, SectionHeader } from "@/components/list-section";
import { ChatDensitySheet } from "@/components/settings/chat-density-sheet";
import { SettingAnchor } from "@/components/settings/setting-anchor";
import { SettingsPageShell } from "@/components/settings/personal/settings-page-shell";
import { Toggle } from "@/components/toggle";
import { useChatDensity } from "@/lib/chat/chat-density";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * Settings → Chat (#6032): how the thread draws on this phone, whether GIFs
 * play on their own (Winston, 2026-11-30, on the account, as Discord's
 * "Automatically play GIFs"), and read receipts on direct messages, as web's
 * Settings → Chat. Density is one row a
 * tap from its sheet, which draws every density so the choice is made by
 * looking (`components.md` §11 § Density, #2252); web sets the same three
 * previews side by side, having the width.
 */
export function ChatSettingsPage() {
  const chatDensitySheetRef = useRef<BottomSheetModal>(null);
  const chatDensity = useChatDensity();
  const readReceipts = useReadReceiptsSetting();
  const autoplayGifs = useAutoplayGifsSetting();

  return (
    <SettingsPageShell title={personalSettingsPageLabel("chat")}>
      <SettingAnchor id="chat-density">
        <SectionHeader>{PERSONAL_SETTINGS_COPY.density}</SectionHeader>
        <ListSection footnote="Applies on this phone.">
          <ListRow
            label="Chat density"
            value={chatDensityLabel(chatDensity)}
            accessibilityHint="Choose how tightly messages are drawn in chat."
            onPress={() => chatDensitySheetRef.current?.present()}
          />
        </ListSection>
      </SettingAnchor>

      <SettingSwitchGroup
        anchor="autoplay-gifs"
        heading={PERSONAL_SETTINGS_COPY.gifs}
        copy={AUTOPLAY_GIFS_COPY}
        setting={autoplayGifs}
      />

      {/* Read receipts (#5519): two-way, as WhatsApp's switch is. */}
      <SettingSwitchGroup
        anchor="read-receipts"
        heading={PERSONAL_SETTINGS_COPY.directMessages}
        copy={READ_RECEIPTS_COPY}
        setting={readReceipts}
      />

      <ChatDensitySheet ref={chatDensitySheetRef} />
    </SettingsPageShell>
  );
}

/**
 * One account switch as its own group (`useUserSettingSwitch`). Drawn once
 * settings have answered, so it never shows on and then flips off for a
 * member who turned it off; a failed save is said under it.
 */
function SettingSwitchGroup({
  anchor,
  heading,
  copy,
  setting,
}: {
  anchor: string;
  heading: string;
  copy: { label: string; description: string; saveFailed: string };
  setting: ReturnType<typeof useUserSettingSwitch>;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  if (!setting.ready) return null;
  return (
    <SettingAnchor id={anchor}>
      <SectionHeader>{heading}</SectionHeader>
      <ListSection>
        <ListRow
          label={copy.label}
          description={copy.description}
          trailing={
            <Toggle
              value={setting.enabled}
              disabled={setting.pending}
              onValueChange={setting.setEnabled}
              accessibilityLabel={copy.label}
            />
          }
        />
      </ListSection>
      {setting.failed ? (
        <Text style={styles.footnoteError}>{copy.saveFailed}</Text>
      ) : null}
    </SettingAnchor>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    footnoteError: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
      paddingHorizontal: tokens.spacing.xs,
    },
  });
}
