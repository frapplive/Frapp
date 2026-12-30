"use client";

import { useRef, useState } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  usePatchOrgConfig,
  usePendingConfigKeys,
  useChapterChatBackground,
  useRemoveChapterLogo,
  useSetChapterChatBackground,
  useSetChatBackgroundHolidaySeason,
  useUploadChapterLogo,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  CHAPTER_BACKGROUND_OPTIONS,
  chapterMarkControls,
  chapterProfileOfflineRefusal,
  holidaySeasonSwitch,
} from "@repo/hooks/chapter-profile-model";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CHAPTER_SHORT_NAME_MAX_LENGTH,
  acceptAttribute,
  inspectUploadFile,
  type ChatBackgroundKey,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { useNetwork } from "@/lib/providers/network-provider";
import { useBackgroundPick } from "../chat/background-photo-pick";
import { TwoColumns } from "../ui/two-columns";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { Button } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import {
  Choices,
  ConfigGate,
  ReadOnlyLine,
  SkeletonField,
} from "./chapter-profile-field";
import { ConfirmDelete } from "./roles-parts";
import { SavedField } from "./saved-field";
import { SkeletonSection } from "./skeleton-section";

/**
 * Chapter profile's Look pages on web (3F4, #7446): Chapter mark and
 * Chat background. The phone's are in
 * `apps/mobile/frapp/settings/chapter-profile-look.tsx`, in the same order
 * and words.
 */

const say = tellAs("chapter-profile-look: line");

/** Says a change can't be made offline, and is true when it can't. */
function useRefuseOffline(): () => boolean {
  return chapterProfileOfflineRefusal(useNetwork().isOffline, say);
}

/**
 * Chapter mark: the logo (upload, replace, remove), the short name, and
 * Show Greek letters, which a chapter whose organization never shows its
 * letters doesn't draw. The logo goes through the profile's routes; the
 * name and the switch through the audited config PATCH, each its own key.
 */
export function MarkView({
  settings,
  council = false,
}: {
  settings: ChapterProfileSettings;
  /** A council's mark is its logo alone: the config's route refuses one. */
  council?: boolean;
}) {
  const mark = chapterMarkControls({
    settings,
    patch: usePatchOrgConfig(),
    isOffline: useNetwork().isOffline,
    lettersPending: usePendingConfigKeys().has("branding"),
    say,
  });
  // The mark draws through `chapterMarkFor`, which keeps an organization's
  // hidden letters out (FIJI).
  const branding = settings.branding;
  if (council) return <LogoRow settings={settings} branding={branding} />;
  return (
    <>
      {settings.canManage ? null : <ReadOnlyLine />}
      <LogoRow settings={settings} branding={branding} />
      <ConfigGate
        settings={settings}
        bars={
          <>
            <SkeletonField />
            <SkeletonSection headed={false} rows={1} />
          </>
        }
      >
        <div className="fr:flex fr:flex-col fr:gap-6">
          <div {...settingMark("short-name")}>
            <SavedField
              label={WORDS.shortName}
              value={settings.branding.short_name ?? ""}
              maxLength={CHAPTER_SHORT_NAME_MAX_LENGTH}
              // Offline holds it; only the role makes it a fact.
              disabled={!mark.canManage}
              locked={!settings.canManage}
              onSave={mark.saveShortName}
            />
          </div>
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
        </div>
      </ConfigGate>
    </>
  );
}

/** The logo: upload, replace, remove. */
function LogoRow({
  settings,
  branding,
}: {
  settings: ChapterProfileSettings;
  branding: Record<string, unknown>;
}) {
  const upload = useUploadChapterLogo();
  const remove = useRemoveChapterLogo();
  const refuseOffline = useRefuseOffline();
  const input = useRef<HTMLInputElement | null>(null);
  const busy = upload.isPending || remove.isPending;
  const editable = settings.canEditProfile;
  const [removing, setRemoving] = useState(false);
  const drop = () => {
    setRemoving(false);
    if (refuseOffline()) return;
    remove
      .mutateAsync()
      .catch((error: unknown) =>
        errorToast({ line: failureLine(error, WORDS.logoRemoveFailed) }),
      );
  };

  const send = async (file: File) => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      errorToast({
        line:
          inspected.reason === "size"
            ? WORDS.logoTooLarge
            : WORDS.logoWrongType,
      });
      return;
    }
    if (refuseOffline()) return;
    try {
      // Stored at 512, as every surface draws it smaller (#2912).
      const image = await downscaleImage(
        { body: file, filename: file.name, contentType: inspected.contentType },
        { keepAlpha: true },
      );
      await upload.mutateAsync(image);
    } catch (error) {
      errorToast({ line: failureLine(error, WORDS.logoFailed) });
    }
  };

  return (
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
        trailing={
          editable ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {settings.logoUrl ? (
                <IconButton
                  symbol="delete"
                  size="small"
                  label={WORDS.removeLogo}
                  disabled={busy}
                  onClick={() => setRemoving(true)}
                />
              ) : null}
              <Button
                label={settings.logoUrl ? WORDS.replaceLogo : WORDS.uploadLogo}
                size="small"
                pending={busy}
                onClick={() => input.current?.click()}
              />
              <input
                ref={input}
                type="file"
                hidden
                accept={acceptAttribute("image")}
                aria-label={WORDS.uploadLogo}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void send(file);
                }}
              />
            </div>
          ) : null
        }
      />
      <ConfirmDelete
        open={removing}
        onOpenChange={setRemoving}
        words={{ title: WORDS.removeLogoTitle, action: WORDS.removeLogo }}
        onConfirm={drop}
      />
    </Group>
  );
}

/**
 * Chat background: the chapter's default, which every channel without its
 * own shows, then the Holiday season's switch (#6149). A pick saves at
 * once; Photo asks for one first and uploads it.
 */
export function BackgroundView({
  settings,
}: {
  settings: ChapterProfileSettings;
}) {
  const current = useChapterChatBackground();
  const setDefault = useSetChapterChatBackground();
  const holiday = useSetChatBackgroundHolidaySeason();
  const { isOffline } = useNetwork();
  const { picking, pick, replacePhoto, fileInput } =
    useBackgroundPick<ChatBackgroundKey>((background, photo) =>
      setDefault.mutateAsync({ background, photo }),
    );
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
        <TwoColumns
          first={
            <SkeletonSection
              headed={false}
              rows={CHAPTER_BACKGROUND_OPTIONS.length}
              row={{ meta: false }}
            />
          }
          side={<SkeletonSection headed={false} rows={1} row={{}} />}
        />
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
  return (
    <>
      {editable ? null : <ReadOnlyLine />}
      <TwoColumns
        first={
          <section
            {...settingMark("chat-background")}
            className="fr:flex fr:flex-col fr:gap-1"
          >
            <Choices
              label={WORDS.background}
              value={picking ?? stored}
              options={CHAPTER_BACKGROUND_OPTIONS}
              editable={editable && !isOffline && !setDefault.isPending}
              onChange={pick}
            />
            {editable && stored === "photo" ? (
              <div className="fr:mt-2">
                <Button
                  label={WORDS.replacePhoto}
                  size="small"
                  pending={setDefault.isPending}
                  disabled={isOffline}
                  onClick={replacePhoto}
                />
              </div>
            ) : null}
            {fileInput}
          </section>
        }
        side={
          <Group>
            <Row
              title={season.label}
              meta={season.meta}
              wrap="whole"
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
        }
      />
    </>
  );
}
