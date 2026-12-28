import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  useChapterChatBackground,
  useConfirmChapterLogo,
  usePatchOrgConfig,
  usePendingConfigKeys,
  useRemoveChapterLogo,
  useRequestChapterLogoUploadUrl,
  useRequestChatBackgroundPhotoUrl,
  useSetChapterChatBackground,
  useSetChatBackgroundHolidaySeason,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import {
  CHAPTER_BACKGROUND_OPTIONS,
  chapterMarkControls,
  chapterProfileOfflineRefusal,
  holidaySeasonSwitch,
} from "@repo/hooks/chapter-profile-model";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CHAPTER_SHORT_NAME_MAX_LENGTH,
  type ChatBackgroundKey,
} from "@repo/validation";
import { saveChatBackgroundPick } from "@/lib/chat/chat-background-photo";
import { useConnection } from "@/lib/connection/use-connection";
import { pickAndSetChapterLogo } from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { Choices, ConfigGate, ReadOnlyLine } from "./chapter-profile-field";
import { ConfirmDelete } from "./roles-parts";
import { SavedField } from "./saved-field";

/**
 * Chapter profile's Look screens on the phone (3F4, #7446), mirroring
 * web's `apps/web/frapp/settings/chapter-profile-look.tsx`: Chapter mark and
 * Chat background, in the same words.
 */

const say = tellAs("chapter-profile-look: line");

/** Says a change can't be made offline, and is true when it can't. */
function useRefuseOffline(): () => boolean {
  return chapterProfileOfflineRefusal(useConnection().isOffline, say);
}

/** Web's `MarkView`: the logo, the short name, Show Greek letters. */
export function MarkScreen({ settings }: { settings: ChapterProfileSettings }) {
  const mark = chapterMarkControls({
    settings,
    patch: usePatchOrgConfig(),
    isOffline: useConnection().isOffline,
    lettersPending: usePendingConfigKeys().has("branding"),
    say,
  });
  // The mark draws through `chapterMarkFor`, which keeps an organization's
  // hidden letters out (FIJI).
  const branding = settings.branding;
  return (
    <>
      {settings.canManage ? null : <ReadOnlyLine />}
      <LogoRow settings={settings} branding={branding} />
      <ConfigGate settings={settings} rows={2}>
        <View style={styles.stack}>
          <View testID={settingTestId("short-name")}>
            <SavedField
              label={WORDS.shortName}
              value={settings.branding.short_name ?? ""}
              maxLength={CHAPTER_SHORT_NAME_MAX_LENGTH}
              // Offline holds it; only the role makes it a fact.
              disabled={!mark.canManage}
              locked={!settings.canManage}
              onSave={mark.saveShortName}
            />
          </View>
          {settings.lettersHidden ? null : (
            <Group>
              <Row
                title={WORDS.showLetters}
                trailing={
                  <Switch
                    label={WORDS.showLetters}
                    checked={mark.showLetters}
                    disabled={mark.lettersDisabled}
                    locked={!settings.canManage}
                    onCheckedChange={mark.setLetters}
                  />
                }
              />
            </Group>
          )}
        </View>
      </ConfigGate>
    </>
  );
}

function LogoRow({
  settings,
  branding,
}: {
  settings: ChapterProfileSettings;
  branding: Record<string, unknown>;
}) {
  const requestUrl = useRequestChapterLogoUploadUrl();
  const confirm = useConfirmChapterLogo();
  const remove = useRemoveChapterLogo();
  const refuseOffline = useRefuseOffline();
  const [busy, setBusy] = useState(false);

  const upload = async () => {
    if (refuseOffline()) return;
    setBusy(true);
    const result = await pickAndSetChapterLogo({
      requestUploadUrl: (body) => requestUrl.mutateAsync(body),
      confirm: (path) => confirm.mutateAsync(path),
    });
    setBusy(false);
    if (result.status === "refused") {
      errorToast({
        line: `${WORDS.logoFailed}. ${result.reason}`,
        track: "chapter-profile-look: logo failed",
      });
    }
  };

  const [removing, setRemoving] = useState(false);
  const drop = () => {
    setRemoving(false);
    if (refuseOffline()) return;
    setBusy(true);
    remove
      .mutateAsync()
      .catch((error: unknown) =>
        errorToast({ line: failureLine(error, WORDS.logoRemoveFailed) }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <View style={styles.stack}>
      <Group>
        <Row
          setting="logo"
          title={WORDS.logo}
          lead={
            <ChapterMark
              name={settings.name}
              logoUrl={settings.logoUrl}
              branding={branding}
              size="page"
            />
          }
        />
      </Group>
      {settings.canEditProfile ? (
        <View style={styles.actions}>
          <Button
            label={settings.logoUrl ? WORDS.replaceLogo : WORDS.uploadLogo}
            pending={busy}
            onPress={() => void upload()}
          />
          {settings.logoUrl && !busy ? (
            <IconButton
              symbol="delete"
              label={WORDS.removeLogo}
              onPress={() => setRemoving(true)}
            />
          ) : null}
        </View>
      ) : null}
      <ConfirmDelete
        open={removing}
        onClose={() => setRemoving(false)}
        words={{ title: WORDS.removeLogoTitle, action: WORDS.removeLogo }}
        onConfirm={drop}
      />
    </View>
  );
}

/** Web's `BackgroundView`: the chapter default, then the Holiday switch. */
export function BackgroundScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const current = useChapterChatBackground();
  const setDefault = useSetChapterChatBackground();
  const requestPhotoUrl = useRequestChatBackgroundPhotoUrl();
  const holiday = useSetChatBackgroundHolidaySeason();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const [picking, setPicking] = useState<ChatBackgroundKey | null>(null);
  const editable = settings.canEditProfile;

  if (!current.data) {
    return current.isError ? (
      <ErrorCard
        title={WORDS.backgroundLoadFailed}
        error={current.error}
        onRetry={() => void current.refetch()}
        retrying={current.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.background}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }

  const stored = current.data.background as ChatBackgroundKey;
  const season = holidaySeasonSwitch({
    stored: current.data.holiday_season,
    holiday,
    editable,
    isOffline,
    say,
  });
  const pick = async (next: ChatBackgroundKey) => {
    if (refuseOffline()) return;
    setPicking(next);
    const result = await saveChatBackgroundPick(next, {
      requestPhotoUrl: ({ filename, contentType }) =>
        requestPhotoUrl.mutateAsync({
          scope: "default",
          filename,
          contentType,
        }),
      save: ({ background, storagePath }) =>
        setDefault.mutateAsync({
          background: background ?? "plain",
          storagePath,
        }),
    });
    setPicking(null);
    if (result.status === "refused")
      errorToast({
        line: result.reason,
        track: "chapter-profile-look: result reason",
      });
  };

  return (
    <>
      {editable ? null : <ReadOnlyLine />}
      <View style={styles.stack}>
        <View testID={settingTestId("chat-background")}>
          <Choices
            label={WORDS.background}
            value={picking ?? stored}
            options={CHAPTER_BACKGROUND_OPTIONS}
            editable={editable && !isOffline && picking === null}
            onChange={(next) => void pick(next)}
          />
        </View>
        {editable && stored === "photo" ? (
          <View style={styles.actions}>
            <Button
              label={WORDS.replacePhoto}
              pending={picking !== null}
              onPress={() => void pick("photo")}
            />
          </View>
        ) : null}
      </View>
      <Group>
        <Row
          title={season.label}
          meta={season.meta}
          trailing={
            <Switch
              track="chapter-profile-look: season label"
              label={season.label}
              checked={season.checked}
              disabled={season.disabled}
              locked={!editable}
              onCheckedChange={season.onChange}
            />
          }
        />
      </Group>
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  actions: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
});
