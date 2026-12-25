import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  BLOCKED_MEMBERS_ERROR_TITLE,
  BLOCKED_MEMBERS_OFFLINE_BODY,
  BLOCKED_MEMBERS_STALE,
  BLOCKED_MEMBERS_TITLE,
} from "@repo/chat-core/block-copy";
import {
  CHAT_DENSITY_OPTIONS,
  chatDensityLabel,
} from "@repo/chat-core/density";
import {
  AUTOPLAY_GIFS_COPY,
  CHAT_PAGE_WORDS,
  READ_RECEIPTS_COPY,
  blockedMembersValue,
  useAutoplayGifsSetting,
  useMemberDisplayNames,
  useReadReceiptsSetting,
  useUserSettings,
  type useUserSettingSwitch,
} from "@repo/hooks";
import { setChatDensity, useChatDensity } from "@/lib/chat/chat-density";
import { AskFirst } from "../chat/moderation-sheets";
import {
  useBlockedPeople,
  useUnblockPersonAsk,
  type BlockedPerson,
} from "@repo/hooks/use-blocked-people";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { Face } from "../ui/face";

/**
 * Settings › Chat on the phone (3F2, #7444; R12Phones): the same rows in
 * the same order and words as web's page
 * (`apps/web/frapp/settings/chat-page.tsx`). Density is kept on this phone;
 * GIFs and read receipts on the account; Blocked members opens its own
 * screen with Unblock.
 */

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

export function ChatScreen() {
  const open = useShellNav();
  const density = useChatDensity();
  const [densitySheet, setDensitySheet] = useState(false);
  const blocked = useBlockedPeople();
  const gifs = useAutoplayGifsSetting();
  const receipts = useReadReceiptsSetting();
  const settings = useUserSettings();

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={SETTINGS_LIST_TITLES.personal}
          title={CHAT_PAGE_WORDS.back}
        />
      }
    >
      <View style={styles.groups}>
        <View>
          <Group>
            <Row
              size="compact"
              setting="chat-density"
              title={CHAT_PAGE_WORDS.density}
              meta={chatDensityLabel(density)}
              trailing={opens}
              onOpen={() => setDensitySheet(true)}
            />
          </Group>
          <GroupNote>{CHAT_PAGE_WORDS.densityLine.phone}</GroupNote>
        </View>
        <Group>
          <SwitchRow
            settingId="autoplay-gifs"
            copy={AUTOPLAY_GIFS_COPY}
            setting={gifs}
          />
          <SwitchRow
            settingId="read-receipts"
            copy={READ_RECEIPTS_COPY}
            setting={receipts}
          />
          <Row
            size="compact"
            setting="blocked-members"
            title={BLOCKED_MEMBERS_TITLE}
            meta={
              blocked.status === "ready"
                ? blockedMembersValue(blocked.people.length)
                : undefined
            }
            trailing={opens}
            onOpen={() =>
              open(settingsPageRoute({ id: "chat" }, { view: "blocked" }))
            }
          />
        </Group>
        {!settings.data && settings.isError ? (
          <ErrorCard
            title={CHAT_PAGE_WORDS.settingsLoadFailed}
            error={settings.error}
            onRetry={() => void settings.refetch()}
          />
        ) : null}
      </View>
      <MenuSheet
        open={densitySheet}
        onClose={() => setDensitySheet(false)}
        title={CHAT_PAGE_WORDS.density}
        label={CHAT_PAGE_WORDS.density}
        entries={CHAT_DENSITY_OPTIONS.map((option) => ({
          label: option.label,
          track: "chat-screen: option label",
          detail: option.description,
          icon: "chat" as const,
          checked: option.value === density,
          onSelect: () => setChatDensity(option.value),
        }))}
      />
    </Screen>
  );
}

/**
 * One account switch (`useUserSettingSwitch`): drawn once settings have
 * answered, so it never shows on and then flips off; held while a save is
 * in flight, and a failed save is said once.
 */
function SwitchRow({
  settingId,
  copy,
  setting,
}: {
  /** The Settings entry the row draws (`settingTestId`). */
  settingId: string;
  copy: { label: string; description: string; saveFailed: string };
  setting: ReturnType<typeof useUserSettingSwitch>;
}) {
  const failed = setting.failed;
  useEffect(() => {
    if (failed)
      errorToast({
        line: failureLine(failed, copy.saveFailed),
        track: "chat-screen: save failed",
      });
  }, [failed, copy.saveFailed]);
  if (!setting.ready) return null;
  return (
    <Row
      setting={settingId}
      title={copy.label}
      meta={copy.description}
      trailing={
        <Switch
          track="chat-screen: copy label"
          label={copy.label}
          checked={setting.enabled}
          disabled={setting.pending}
          onCheckedChange={setting.setEnabled}
        />
      }
    />
  );
}

/**
 * Blocked members, as its own screen: the one place a block can always be
 * undone (`spec/behavior/chat/README.md` § Block). Unblock asks first, then
 * brings the member's hidden messages back.
 */
export function BlockedMembersScreen() {
  const blocked = useBlockedPeople();
  const { people } = blocked;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const [asking, setAsking] = useState<BlockedPerson | null>(null);
  const unblock = useUnblockPersonAsk(asking);
  const note =
    blocked.status === "unavailable" && people.length > 0
      ? BLOCKED_MEMBERS_STALE
      : null;

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={CHAT_PAGE_WORDS.back}
          title={BLOCKED_MEMBERS_TITLE}
        />
      }
    >
      <View style={styles.groups}>
        {blocked.status === "loading" &&
        people.length === 0 ? null : blocked.isPaused && people.length === 0 ? (
          // The first read waits for the network: a retry can't help.
          <EmptyLine line={BLOCKED_MEMBERS_OFFLINE_BODY} />
        ) : blocked.status === "unavailable" && people.length === 0 ? (
          <ErrorCard
            title={BLOCKED_MEMBERS_ERROR_TITLE}
            onRetry={blocked.retry}
            retrying={blocked.isRetrying}
          />
        ) : people.length === 0 ? (
          <Group>
            <EmptyPlace place="blocked" />
          </Group>
        ) : (
          <Group>
            {people.map((person) => (
              <Row
                key={person.key}
                size="compact"
                // Each one's face, as a member's row reads everywhere else
                // (Paul's recording, 2026-12-19: names alone).
                lead={
                  person.from === "chapter" ? (
                    <Face
                      size="small"
                      name={person.name}
                      src={avatarFor(person.userId)}
                      tint={avatarTintFor(person.userId)}
                    />
                  ) : (
                    <Face size="small" name={null} symbol="person" />
                  )
                }
                title={person.name}
                wrap
                meta={person.from === "suggestions" ? person.when : undefined}
                trailing={
                  <Button
                    size="small"
                    label={CHAT_PAGE_WORDS.unblock}
                    accessibilityLabel={`${CHAT_PAGE_WORDS.unblock} ${person.name}`}
                    onPress={() => setAsking(person)}
                  />
                }
              />
            ))}
          </Group>
        )}
        {note ? <GroupNote>{note}</GroupNote> : null}
      </View>
      {/* The same ask a member's page makes (`UnblockDialog`, #7529). */}
      <AskFirst
        open={asking !== null}
        onClose={() => setAsking(null)}
        {...unblock}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
});
