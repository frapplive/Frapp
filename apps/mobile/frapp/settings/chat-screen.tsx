import { useState } from "react";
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
} from "@repo/hooks";
import { useFindable } from "@repo/hooks/findable";
import { setChatDensity, useChatDensity } from "@/lib/chat/chat-density";
import { AskFirst } from "../chat/moderation-sheets";
import {
  useBlockedPeople,
  useUnblockPersonAsk,
  type BlockedPerson,
} from "@repo/hooks/use-blocked-people";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { PickerRow } from "@repo/ui/phone/picker-row";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { FindableSection } from "./findable-section";
import { SwitchRow } from "./switch-row";
import { Face } from "@repo/ui/phone/face";
import { tellAs } from "@repo/ui/phone/toast";

/** Says a switch that couldn't be saved. */
const tellSave = tellAs("chat-screen: save failed");

/**
 * Settings › Chat on the phone (3F2, #7444; R12Phones): the same rows in
 * the same order and words as web's page
 * (`apps/web/frapp/settings/chat-page.tsx`). Density is kept on this phone;
 * GIFs and read receipts on the account; Blocked members opens its own
 * screen with Unblock; and whether people at other chapters can find you, in
 * this chapter.
 */

export function ChatScreen() {
  const open = useShellNav();
  const density = useChatDensity();
  const blocked = useBlockedPeople();
  const gifs = useAutoplayGifsSetting(tellSave);
  const receipts = useReadReceiptsSetting(tellSave);
  const settings = useUserSettings();

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={CHAT_PAGE_WORDS.back} />}
    >
      <View style={styles.groups}>
        <View>
          <Group>
            <PickerRow
              size="compact"
              setting="chat-density"
              title={CHAT_PAGE_WORDS.density}
              shown={chatDensityLabel(density)}
              track="Chat density"
              value={density}
              options={CHAT_DENSITY_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
                detail: option.description,
              }))}
              onChange={setChatDensity}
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
            value={
              blocked.status === "ready"
                ? blockedMembersValue(blocked.people.length)
                : null
            }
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
        <OtherChapters />
      </View>
    </Screen>
  );
}

/** Reads the switch apart from the page, which needn't draw again with the list it rides on. */
function OtherChapters() {
  const findable = useFindable(tellSave);
  return findable && <FindableSection {...findable} />;
}

/**
 * Blocked members, as its own screen: the one place a block can always be
 * undone (`spec/behavior/chat/README.md` § Block). Unblock asks first, then
 * brings the member's hidden messages back.
 */
export function BlockedMembersScreen() {
  const blocked = useBlockedPeople();
  const { people } = blocked;
  const { avatarTintFor } = useMemberDisplayNames();
  const [asking, setAsking] = useState<BlockedPerson | null>(null);
  const unblock = useUnblockPersonAsk(asking);
  const note =
    blocked.status === "unavailable" && people.length > 0
      ? BLOCKED_MEMBERS_STALE
      : null;

  return (
    <Screen
      bar={{ backTo: CHAT_PAGE_WORDS.back }}

      header={<Header title={BLOCKED_MEMBERS_TITLE} />}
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
                      src={person.avatar}
                      tint={avatarTintFor(person.userId)}
                    />
                  ) : (
                    <Face size="small" name={null} symbol="person" />
                  )
                }
                title={person.name}
                wrap
                meta={
                  person.from === "suggestions"
                    ? person.when
                    : (person.where ?? undefined)
                }
                trailing={
                  <Button
                    size="small"
                    label={CHAT_PAGE_WORDS.unblock}
                    says={`${CHAT_PAGE_WORDS.unblock} ${person.name}`}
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
