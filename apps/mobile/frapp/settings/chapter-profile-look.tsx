import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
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
  useUpdateChapter,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  CHAPTER_BACKGROUND_OPTIONS,
  chapterMarkControls,
  chapterProfileOfflineRefusal,
  holidaySeasonSwitch,
  useAccentPicker,
} from "@repo/hooks/chapter-profile-model";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CHAPTER_SHORT_NAME_MAX_LENGTH,
  CHAT_BACKGROUND_PHOTO_NOTE,
  type ChatBackgroundKey,
} from "@repo/validation";
import { saveChatBackgroundPick } from "@/lib/chat/chat-background-photo";
import { useConnection } from "@/lib/connection/use-connection";
import { pickAndSetChapterLogo } from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { ChapterMark } from "../shell/chapter-mark";
import { color, radius, size, space } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Group, Row, GroupNote } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { errorToast, tellAs } from "../ui/toast";
import { Choices, ConfigGate, ReadOnlyLine } from "./chapter-profile-field";
import { ConfirmDelete } from "./roles-parts";
import { SavedField } from "./saved-field";

/**
 * Chapter profile's Look screens on the phone (3F4, #7446), mirroring
 * web's `apps/web/frapp/settings/chapter-profile-look.tsx`: Chapter mark,
 * Accent color and Chat background, in the same order and words.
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
          <View style={styles.edge} testID={settingTestId("short-name")}>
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
              size="large"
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

/** Web's `AccentView`: the swatches, then a typed color. */
export function AccentScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const accent = useAccentPicker({
    settings,
    update: useUpdateChapter(),
    isOffline: useConnection().isOffline,
    say,
  });

  const group = (title: string, swatches: readonly AccentSwatch[]) => (
    <View>
      <SectionHeader title={title} />
      <View style={styles.swatches}>
        {swatches.map((swatch) => (
          <Swatch
            key={`${swatch.name}-${swatch.hex}`}
            swatch={swatch}
            picked={accent.picked(swatch)}
            disabled={!accent.editable}
            onPick={() => accent.pick(swatch.hex)}
          />
        ))}
      </View>
    </View>
  );

  return (
    <>
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      {settings.canEditProfile
        ? accent.groups.map((entry) => group(entry.title, entry.swatches))
        : null}
      <View style={styles.edge} testID={settingTestId("accent")}>
        <SavedField
          label={
            settings.canEditProfile ? WORDS.customColor : WORDS.accentColor
          }
          value={settings.canEditProfile ? accent.shown : accent.shownName}
          maxLength={7}
          disabled={!accent.editable}
          locked={!settings.canEditProfile}
          check={accent.checkCustom}
          onSave={accent.saveCustom}
        />
      </View>
    </>
  );
}

function Swatch({
  swatch,
  picked,
  disabled,
  onPick,
}: {
  swatch: AccentSwatch;
  picked: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={swatch.name}
      accessibilityState={{ selected: picked, disabled }}
      disabled={disabled}
      onPress={onPick}
      style={[styles.swatchFrame, picked && styles.swatchPicked]}
    >
      <View style={[styles.swatchFill, { backgroundColor: swatch.hex }]}>
        {picked ? <Symbol name="check" size="small" tint={color.text} /> : null}
      </View>
    </Pressable>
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
        <GroupNote>{CHAT_BACKGROUND_PHOTO_NOTE}</GroupNote>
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
  edge: { paddingHorizontal: size.screenInset },
  actions: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  swatchFrame: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.button,
    padding: space[0.5],
  },
  // The ring around the picked one: the frame's fill, showing past its color.
  swatchPicked: { backgroundColor: color.text },
  swatchFill: {
    flex: 1,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
  },
});
