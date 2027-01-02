import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  INTELLIGENCE_PAGE_WORDS,
  settingsPageById,
  useSettingsPages,
} from "@repo/hooks";
import { useIntelligenceSettings } from "@repo/hooks/intelligence-settings";
import { CONTROL_WORDS, FRAPP_AI_COPY } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { PRIVACY_LINK } from "@/lib/more/legal";
import { useMeetGate } from "../ask/meet-sheet";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, font, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Header } from "../ui/header";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Your Frapp Intelligence page on the phone (3F3, #7445; R15Settings): the
 * same rows in the same order and words as web's
 * (`apps/web/frapp/settings/intelligence-page.tsx`), from the one
 * `useIntelligenceSettings`. Where the server has no AI the page has nothing
 * to change, and draws nothing, as web's does.
 */
export function IntelligenceScreen() {
  const { isOffline } = useConnection();
  const { context } = useSettingsPages("phone");
  const { ensureConsent, consentSheet } = useMeetGate();
  const settings = useIntelligenceSettings({
    context,
    isOffline,
    ensureConsent,
    toast,
    errorToast,
  });
  const { status, failed } = settings;

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={settingsPageById("intelligence").title} />}
    >
      {status === "loading" ? (
        <Skeleton label={FRAPP_AI_COPY.settingsTitle}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : status === "offline" ? (
        <EmptyLine line={FRAPP_AI_COPY.offlineDescription} />
      ) : failed ? (
        <ErrorCard
          title={FRAPP_AI_COPY.loadFailed}
          error={failed.error}
          onRetry={failed.retry}
          retrying={failed.retrying}
        />
      ) : status === "unavailable" ? null : (
        <IntelligenceRows {...settings} />
      )}
      {consentSheet}
    </Screen>
  );
}

function IntelligenceRows({
  on,
  held,
  flip,
  remove,
  chapter,
}: ReturnType<typeof useIntelligenceSettings>) {
  const open = useShellNav();

  return (
    <View style={styles.groups}>
      <View>
        <Group>
          <Row
            setting="frapp-ai"
            title={FRAPP_AI_COPY.settingsSwitch}
            meta={FRAPP_AI_COPY.settingsCaption}
            wrap="whole"
            trailing={
              <Switch
                label={FRAPP_AI_COPY.settingsSwitch}
                checked={on}
                disabled={held}
                onCheckedChange={flip}
              />
            }
          />
          {on ? (
            <Row
              size="compact"
              danger
              setting="delete-history"
              title={INTELLIGENCE_PAGE_WORDS.deleteHistory}
              onOpen={remove.ask}
            />
          ) : null}
        </Group>
        <GroupNote>
          {FRAPP_AI_COPY.settingsFootnote}{" "}
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() =>
              void WebBrowser.openBrowserAsync(PRIVACY_LINK.url).catch(
                () => undefined,
              )
            }
          >
            {FRAPP_AI_COPY.privacyLink}
          </Text>
          .
        </GroupNote>
      </View>
      {chapter ? (
        <View>
          {chapter.name ? <SectionHeader title={chapter.name} /> : null}
          <Group>
            <Row
              size="compact"
              title={INTELLIGENCE_PAGE_WORDS.chapterRow}
              value={chapter.value}
              onOpen={() =>
                open(settingsPageRoute({ id: "chapter-intelligence" }))
              }
            />
          </Group>
        </View>
      ) : null}
      <Dialog
        open={remove.asking}
        busy={remove.pending}
        title={INTELLIGENCE_PAGE_WORDS.deleteHistoryTitle}
        line={remove.line}
        onClose={remove.close}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              pending={remove.pending}
              onPress={remove.close}
            />
            <Button
              variant="danger"
              label={INTELLIGENCE_PAGE_WORDS.deleteHistoryConfirm}
              unmet={remove.unmet}
              pending={remove.pending}
              onPress={remove.confirm}
            />
          </>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  link: {
    fontFamily: font.semibold,
    color: color.text,
    textDecorationLine: "underline",
  },
});
