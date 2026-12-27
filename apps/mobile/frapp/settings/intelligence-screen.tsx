import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  INTELLIGENCE_PAGE_WORDS,
  isSettingListed,
  settingEntryById,
  settingsPageById,
  useAiChapterSettings,
  useAiConsent,
  useCurrentChapter,
  useFrappAiChoice,
  useSettingsPages,
  failureLine,
} from "@repo/hooks";
import { useDeleteAllAskConversations } from "@repo/hooks/use-ask-history";
import {
  AI_SWITCHES,
  CONTROL_WORDS,
  FRAPP_AI_COPY,
  aiSwitchesInEffect,
} from "@repo/validation";
import { PRIVACY_LINK } from "@/lib/more/legal";
import { useMeetGate } from "../ask/meet-sheet";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, font, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Your Frapp Intelligence page on the phone (3F3, #7445; R15Settings): the
 * same rows in the same order and words as web's. Off, it is one row: the
 * switch, which opens Meet Frapp Intelligence, the one place it is turned
 * on (`spec/behavior/ai.md` § Consent). On, the switch turns it off at
 * once, and Delete your threads asks, then deletes every chat kept in this
 * chapter. Whoever can change the chapter's switches (`chapter-ai`'s
 * `requires`, the president) also has the door to them under the chapter's
 * name, whatever their own answer. Where the server has no AI the page has
 * nothing to change, and draws nothing, as web's does.
 */
export function IntelligenceScreen() {
  const consentRead = useAiConsent();
  const choice = useFrappAiChoice();
  const { ensureConsent, consentSheet } = useMeetGate();
  const consent = choice.consent;

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={settingsPageById("intelligence").title} />}
    >
      {consent === undefined ? (
        consentRead.isError ? (
          <ErrorCard
            title={FRAPP_AI_COPY.loadFailed}
            error={consentRead.error}
            retrying={consentRead.isFetching}
            onRetry={() => void consentRead.refetch()}
          />
        ) : consentRead.isPaused ? (
          // The first read waits for the network: a retry can't help.
          <EmptyLine line={FRAPP_AI_COPY.offlineDescription} />
        ) : (
          <Skeleton label={FRAPP_AI_COPY.settingsTitle}>
            <Group>
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </Skeleton>
        )
      ) : consent === null ? null : (
        <IntelligenceRows
          on={consent.answer === "yes"}
          pending={choice.pending}
          turnOn={() => void ensureConsent().catch(() => undefined)}
          turnOff={() =>
            choice.notNow().then(
              () => toast({ line: FRAPP_AI_COPY.turnedOff }),
              (error: unknown) =>
                errorToast({
                  line: failureLine(error, FRAPP_AI_COPY.turnOffFailed),
                }),
            )
          }
        />
      )}
      {consentSheet}
    </Screen>
  );
}

function IntelligenceRows({
  on,
  pending,
  turnOn,
  turnOff,
}: {
  on: boolean;
  pending: boolean;
  turnOn: () => void;
  turnOff: () => void;
}) {
  const open = useShellNav();
  const chapterName = useCurrentChapter().data?.name;
  const { context } = useSettingsPages("phone");
  const chapterAiEntry = settingEntryById("chapter-ai");
  const officer = !!chapterAiEntry && isSettingListed(chapterAiEntry, context);
  const chapterAi = useAiChapterSettings({ enabled: officer });
  const deleteAll = useDeleteAllAskConversations();
  const [asking, setAsking] = useState(false);

  async function deleteHistory() {
    try {
      const count = await deleteAll.mutateAsync();
      setAsking(false);
      toast({
        line: INTELLIGENCE_PAGE_WORDS.deleted(count),
        track: "intelligence-screen: deleted",
      });
    } catch (error) {
      setAsking(false);
      errorToast({
        line: failureLine(error, INTELLIGENCE_PAGE_WORDS.deleteFailed),
        track: "intelligence-screen: delete failed",
      });
    }
  }

  return (
    <View style={styles.groups}>
      <View>
        <Group>
          <Row
            setting="frapp-ai"
            title={FRAPP_AI_COPY.settingsSwitch}
            meta={FRAPP_AI_COPY.settingsCaption}
            trailing={
              <Switch
                label={FRAPP_AI_COPY.settingsSwitch}
                checked={on}
                disabled={pending}
                onCheckedChange={(next) => (next ? turnOn() : turnOff())}
              />
            }
          />
          {on ? (
            <Row
              size="compact"
              danger
              setting="delete-history"
              title={INTELLIGENCE_PAGE_WORDS.deleteHistory}
              onOpen={() => setAsking(true)}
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
      {officer && chapterAi.data ? (
        <View>
          {chapterName ? <SectionHeader title={chapterName} /> : null}
          <Group>
            <Row
              size="compact"
              title={INTELLIGENCE_PAGE_WORDS.chapterRow}
              meta={INTELLIGENCE_PAGE_WORDS.chapterValue(
                aiSwitchesInEffect(chapterAi.data),
                AI_SWITCHES.length,
              )}
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
              onOpen={() =>
                open(settingsPageRoute({ id: "chapter-intelligence" }))
              }
            />
          </Group>
        </View>
      ) : null}
      <Dialog
        open={asking}
        title={INTELLIGENCE_PAGE_WORDS.deleteHistoryTitle}
        line={INTELLIGENCE_PAGE_WORDS.deleteHistoryLine(chapterName)}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(false)}
            />
            <Button
              variant="danger"
              label={INTELLIGENCE_PAGE_WORDS.deleteHistoryConfirm}
              pending={deleteAll.isPending}
              onPress={() => void deleteHistory()}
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
