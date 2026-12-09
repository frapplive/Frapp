import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BLOCKED_MEMBERS_EMPTY_TITLE,
  BLOCKED_MEMBERS_ERROR_TITLE,
  BLOCKED_MEMBERS_SCOPE,
  BLOCKED_MEMBERS_STALE,
  UNNAMED_MEMBER,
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
  useBlockedUserIds,
  useMemberDisplayNames,
  useReadReceiptsSetting,
  type useUserSettingSwitch,
} from "@repo/hooks";
import {
  confirmUnblockMember,
  useBlockActions,
} from "@/lib/chat/block-actions";
import { setChatDensity, useChatDensity } from "@/lib/chat/chat-density";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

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
  const blocked = useBlockedUserIds();
  const gifs = useAutoplayGifsSetting();
  const receipts = useReadReceiptsSetting();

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
              title={CHAT_PAGE_WORDS.density}
              meta={chatDensityLabel(density)}
              trailing={opens}
              onOpen={() => setDensitySheet(true)}
            />
          </Group>
          <Text style={styles.footnote}>
            {CHAT_PAGE_WORDS.densityLine.phone}
          </Text>
        </View>
        <Group>
          <SwitchRow copy={AUTOPLAY_GIFS_COPY} setting={gifs} />
          <SwitchRow copy={READ_RECEIPTS_COPY} setting={receipts} />
          <Row
            size="compact"
            title={CHAT_PAGE_WORDS.blocked}
            meta={
              blocked.status === "ready"
                ? blockedMembersValue(blocked.ids.size)
                : undefined
            }
            trailing={opens}
            onOpen={() =>
              open(settingsPageRoute({ id: "chat" }, { view: "blocked" }))
            }
          />
        </Group>
      </View>
      <MenuSheet
        open={densitySheet}
        onClose={() => setDensitySheet(false)}
        title={CHAT_PAGE_WORDS.density}
        label={CHAT_PAGE_WORDS.density}
        entries={CHAT_DENSITY_OPTIONS.map((option) => ({
          label: option.label,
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
  copy,
  setting,
}: {
  copy: { label: string; description: string; saveFailed: string };
  setting: ReturnType<typeof useUserSettingSwitch>;
}) {
  const failed = setting.failed;
  useEffect(() => {
    if (failed) toast({ line: copy.saveFailed });
  }, [failed, copy.saveFailed]);
  if (!setting.ready) return null;
  return (
    <Row
      title={copy.label}
      meta={copy.description}
      trailing={
        <Switch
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
  const blocked = useBlockedUserIds();
  const { nameFor } = useMemberDisplayNames();
  const { unblock, isPending } = useBlockActions();
  const rows = [...blocked.ids]
    .map((id) => ({ id, name: nameFor(id) ?? UNNAMED_MEMBER }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={CHAT_PAGE_WORDS.back}
          title={CHAT_PAGE_WORDS.blocked}
        />
      }
    >
      <View style={styles.groups}>
        {blocked.status === "loading" &&
        rows.length === 0 ? null : blocked.status === "unavailable" &&
          rows.length === 0 ? (
          <ErrorCard
            title={BLOCKED_MEMBERS_ERROR_TITLE}
            onRetry={blocked.retry}
            retrying={blocked.isRetrying}
          />
        ) : rows.length === 0 ? (
          <EmptyLine line={BLOCKED_MEMBERS_EMPTY_TITLE} />
        ) : (
          <Group>
            {rows.map((row) => (
              <Row
                key={row.id}
                size="compact"
                title={row.name}
                trailing={
                  <Button
                    size="base"
                    label={CHAT_PAGE_WORDS.unblock}
                    accessibilityLabel={`${CHAT_PAGE_WORDS.unblock} ${row.name}`}
                    pending={isPending}
                    onPress={() =>
                      confirmUnblockMember({
                        name: row.name,
                        run: () => unblock(row.id),
                      })
                    }
                  />
                }
              />
            ))}
          </Group>
        )}
        <Text style={styles.footnote}>
          {blocked.status === "unavailable" && rows.length > 0
            ? BLOCKED_MEMBERS_STALE
            : BLOCKED_MEMBERS_SCOPE}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
