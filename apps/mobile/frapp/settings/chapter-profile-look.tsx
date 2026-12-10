import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  accentSwatchGroups,
  customAccentHex,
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
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  chapterMarkDraftOf,
  chapterMarkLettersDiff,
  chapterMarkShortNameDiff,
} from "@repo/hooks/chapter-tab";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CHAPTER_SHORT_NAME_MAX_LENGTH,
  CHAT_BACKGROUND_BUILT_INS,
  CHAT_BACKGROUND_LABELS,
  CHAT_BACKGROUND_PHOTO_NOTE,
  HOLIDAY_SEASON_COPY,
  type ChatBackgroundKey,
} from "@repo/validation";
import { saveChatBackgroundPick } from "@/lib/chat/chat-background-photo";
import { useConnection } from "@/lib/connection/use-connection";
import { pickAndSetChapterLogo } from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { ChapterMark } from "../shell/chapter-mark";
import { color, radius, size, space } from "../theme";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import {
  Choices,
  ConfigGate,
  Footnote,
  ReadOnlyLine,
} from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * Chapter profile's Look screens on the phone (3F4, #7446), mirroring
 * web's `apps/web/frapp/settings/chapter-profile-look.tsx`: Chapter mark,
 * Accent color and Chat background, in the same order and words.
 */

/** Says a change can't be made offline, and is true when it can't. */
function useRefuseOffline(): () => boolean {
  const { isOffline } = useConnection();
  return () => {
    if (isOffline) toast({ line: WORDS.offline });
    return isOffline;
  };
}

/** Web's `MarkView`: the logo, the short name, Show Greek letters. */
export function MarkScreen({ settings }: { settings: ChapterProfileSettings }) {
  const { isOffline } = useConnection();
  const patch = usePatchOrgConfig();
  const lettersPending = usePendingConfigKeys().has("branding");
  const canManage = settings.canManage && !isOffline;
  // The mark draws through `chapterMarkFor`, which keeps an organization's
  // hidden letters out (FIJI).
  const branding = settings.branding;
  return (
    <>
      {settings.canManage ? null : <ReadOnlyLine />}
      <LogoRow settings={settings} branding={branding} />
      <ConfigGate settings={settings} rows={2}>
        <View style={styles.stack}>
          <SavedField
            label={WORDS.shortName}
            value={settings.branding.short_name ?? ""}
            maxLength={CHAPTER_SHORT_NAME_MAX_LENGTH}
            disabled={!canManage}
            onSave={(next) =>
              savedOrSaid(() =>
                patch.mutateAsync({
                  branding: chapterMarkShortNameDiff(
                    next,
                    settings.branding,
                    settings.lettersHidden,
                  ),
                }),
              )
            }
          />
          {settings.lettersHidden ? null : (
            <Group>
              <Row
                title={WORDS.showLetters}
                trailing={
                  <Switch
                    label={WORDS.showLetters}
                    checked={chapterMarkDraftOf(branding).showLetters}
                    disabled={!canManage || lettersPending}
                    onCheckedChange={(next) =>
                      void patch
                        .mutateAsync({
                          branding: chapterMarkLettersDiff(next, false),
                        })
                        .catch(() => toast({ line: WORDS.lettersFailed }))
                    }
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
      toast({ line: `${WORDS.logoFailed}. ${result.reason}` });
    }
  };

  const drop = () => {
    if (refuseOffline()) return;
    setBusy(true);
    remove
      .mutateAsync()
      .catch((error: unknown) =>
        toast({ line: `${WORDS.logoRemoveFailed}. ${errorCopy(error)}` }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <View style={styles.stack}>
      <Group>
        <Row
          title={WORDS.logo}
          meta={settings.logoUrl ? WORDS.logoAdded : WORDS.logoNone}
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
            size="base"
            label={settings.logoUrl ? WORDS.replaceLogo : WORDS.uploadLogo}
            pending={busy}
            onPress={() => void upload()}
          />
          {settings.logoUrl ? (
            <Button
              size="base"
              variant="quietDanger"
              label={WORDS.removeLogo}
              pending={busy}
              onPress={drop}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Web's `AccentView`: the swatches, then a typed color. */
export function AccentScreen({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const update = useUpdateChapter();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const [picking, setPicking] = useState<string | null>(null);
  const shown = picking ?? settings.accent;
  const editable = settings.canEditProfile && !isOffline;
  const { organization, more } = accentSwatchGroups(settings.orgName);

  const pick = (hex: string) => {
    if (refuseOffline() || hex.toUpperCase() === shown.toUpperCase()) return;
    setPicking(hex);
    update
      .mutateAsync({ accent_color: hex })
      .catch(() => toast({ line: WORDS.accentFailed }))
      .finally(() => setPicking(null));
  };

  const group = (title: string, swatches: readonly AccentSwatch[]) => (
    <View>
      <SectionHeader title={title} />
      <View style={styles.swatches}>
        {swatches.map((swatch) => (
          <Swatch
            key={`${swatch.name}-${swatch.hex}`}
            swatch={swatch}
            picked={swatch.hex.toUpperCase() === shown.toUpperCase()}
            disabled={!editable}
            onPick={() => pick(swatch.hex)}
          />
        ))}
      </View>
    </View>
  );

  return (
    <>
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      {organization.length > 0 ? group(WORDS.organization, organization) : null}
      {group(organization.length > 0 ? WORDS.moreColors : WORDS.colors, more)}
      <SavedField
        label={WORDS.customColor}
        value={shown}
        maxLength={7}
        disabled={!editable}
        check={(next) =>
          customAccentHex(next) ? null : WORDS.customColorProblem
        }
        onSave={(next) =>
          savedOrSaid(
            () => update.mutateAsync({ accent_color: customAccentHex(next)! }),
            WORDS.accentFailed,
          )
        }
      />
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

const BACKGROUND_OPTIONS = [
  ...CHAT_BACKGROUND_BUILT_INS.map((key) => ({
    value: key as ChatBackgroundKey,
    title: CHAT_BACKGROUND_LABELS[key],
  })),
  { value: "photo" as ChatBackgroundKey, title: CHAT_BACKGROUND_LABELS.photo },
];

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
    if (result.status === "refused") toast({ line: result.reason });
  };

  return (
    <>
      {editable ? null : <ReadOnlyLine />}
      <View style={styles.stack}>
        <Choices
          label={WORDS.background}
          value={picking ?? stored}
          options={BACKGROUND_OPTIONS}
          editable={editable && !isOffline && picking === null}
          onChange={(next) => void pick(next)}
        />
        <Footnote>{CHAT_BACKGROUND_PHOTO_NOTE}</Footnote>
        {editable && stored === "photo" ? (
          <View style={styles.actions}>
            <Button
              size="base"
              label={WORDS.replacePhoto}
              pending={picking !== null}
              onPress={() => void pick("photo")}
            />
          </View>
        ) : null}
      </View>
      <Group>
        <Row
          title={HOLIDAY_SEASON_COPY.label}
          meta={HOLIDAY_SEASON_COPY.description}
          trailing={
            <Switch
              label={HOLIDAY_SEASON_COPY.label}
              checked={current.data.holiday_season ?? true}
              disabled={!editable || isOffline}
              onCheckedChange={(next) =>
                holiday.mutate(next, {
                  onError: () =>
                    toast({ line: HOLIDAY_SEASON_COPY.saveFailed }),
                })
              }
            />
          }
        />
      </Group>
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  actions: { flexDirection: "row", gap: space[2] },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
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
