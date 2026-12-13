"use client";

import { Check } from "lucide-react";
import { useRef, useState } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  chatBackgroundErrorCopy,
  usePatchOrgConfig,
  usePendingConfigKeys,
  useChapterChatBackground,
  useRemoveChapterLogo,
  useSetChapterChatBackground,
  useSetChatBackgroundHolidaySeason,
  useUpdateChapter,
  useUploadChapterLogo,
  type ChapterProfileSettings,
} from "@repo/hooks";
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  CHAPTER_BACKGROUND_OPTIONS,
  chapterMarkControls,
  chapterProfileOfflineRefusal,
  holidaySeasonSwitch,
  useAccentPicker,
} from "@repo/hooks/chapter-profile-model";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CHAT_BACKGROUND_PHOTO_NOTE,
  CHAPTER_SHORT_NAME_MAX_LENGTH,
  acceptAttribute,
  inspectUploadFile,
  type ChatBackgroundKey,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { useNetwork } from "@/lib/providers/network-provider";
import { ChapterMark } from "../shell/chapter-mark";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Choices, ConfigGate, ReadOnlyLine } from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";

/**
 * Chapter profile's Look pages on web (3F4, #7446): Chapter mark, Accent
 * color and Chat background. The phone's are in
 * `apps/mobile/frapp/settings/chapter-profile-look.tsx`, in the same order
 * and words.
 */

function say(line: string) {
  toast({ line });
}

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
export function MarkView({ settings }: { settings: ChapterProfileSettings }) {
  const mark = chapterMarkControls({
    settings,
    patch: usePatchOrgConfig(),
    isOffline: useNetwork().isOffline,
    lettersPending: usePendingConfigKeys().has("branding"),
    savedOrSaid,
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
        <div className="fr:flex fr:flex-col fr:gap-6">
          <SavedField
            label={WORDS.shortName}
            value={settings.branding.short_name ?? ""}
            maxLength={CHAPTER_SHORT_NAME_MAX_LENGTH}
            disabled={!mark.canManage}
            onSave={mark.saveShortName}
          />
          {settings.lettersHidden ? null : (
            <Group>
              <Row
                title={WORDS.showLetters}
                trailing={
                  <Switch
                    label={WORDS.showLetters}
                    checked={mark.showLetters}
                    disabled={mark.lettersDisabled}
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

/** The logo: upload, replace, remove. Council profile draws it on its own (#7695). */
export function LogoRow({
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

  const send = async (file: File) => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      toast({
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
      toast({ line: `${WORDS.logoFailed}. ${errorCopy(error)}` });
    }
  };

  return (
    <Group>
      <Row
        title={WORDS.logo}
        lead={
          <ChapterMark
            name={settings.name}
            logoUrl={settings.logoUrl}
            branding={branding}
            size="large"
          />
        }
        meta={settings.logoUrl ? WORDS.logoAdded : WORDS.logoNone}
        trailing={
          editable ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {settings.logoUrl ? (
                <Button
                  size="small"
                  variant="quietDanger"
                  pending={busy}
                  onClick={() => {
                    if (refuseOffline()) return;
                    remove.mutateAsync().catch((error: unknown) =>
                      toast({
                        line: `${WORDS.logoRemoveFailed}. ${errorCopy(error)}`,
                      }),
                    );
                  }}
                >
                  {WORDS.removeLogo}
                </Button>
              ) : null}
              <Button
                size="small"
                pending={busy}
                onClick={() => input.current?.click()}
              >
                {settings.logoUrl ? WORDS.replaceLogo : WORDS.uploadLogo}
              </Button>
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
    </Group>
  );
}

/**
 * Accent color: the organization's own colors first, then the common ones,
 * and a typed color for one that is neither. A pick saves at once and shows
 * at once; a failure says so and puts the stored one back.
 */
export function AccentView({ settings }: { settings: ChapterProfileSettings }) {
  const accent = useAccentPicker({
    settings,
    update: useUpdateChapter(),
    isOffline: useNetwork().isOffline,
    savedOrSaid,
    say,
  });

  const group = (title: string, swatches: readonly AccentSwatch[]) => (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={title} />
      <div
        role="group"
        aria-label={title}
        className="fr:flex fr:flex-wrap fr:gap-2"
      >
        {swatches.map((swatch) => (
          <Swatch
            key={`${swatch.name}-${swatch.hex}`}
            swatch={swatch}
            picked={accent.picked(swatch)}
            disabled={!accent.editable}
            onPick={() => accent.pick(swatch.hex)}
          />
        ))}
      </div>
    </section>
  );

  return (
    <>
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      {accent.groups.map((entry) => group(entry.title, entry.swatches))}
      <SavedField
        label={WORDS.customColor}
        value={accent.shown}
        maxLength={7}
        disabled={!accent.editable}
        check={accent.checkCustom}
        onSave={accent.saveCustom}
      />
    </>
  );
}

/**
 * One color, named for a screen reader and on hover, with a check when
 * picked. The founder's colour step offers the same swatches (#6562).
 */
export function Swatch({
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
    <button
      type="button"
      aria-label={swatch.name}
      aria-pressed={picked}
      disabled={disabled}
      onClick={onPick}
      className="fr:flex fr:size-control-large fr:items-center fr:justify-center fr:rounded-full fr:border-2 fr:border-transparent fr:p-0.5 fr:aria-pressed:border-text fr:disabled:cursor-default fr:disabled:opacity-disabled"
    >
      <span
        className="fr:flex fr:size-full fr:items-center fr:justify-center fr:rounded-full"
        // A swatch paints the color it offers, as stored.
        style={{ backgroundColor: swatch.hex }}
      >
        {picked ? (
          <Check
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text fr:mix-blend-difference"
          />
        ) : null}
      </span>
    </button>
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
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useNetwork();
  const input = useRef<HTMLInputElement | null>(null);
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
  const save = (
    background: ChatBackgroundKey,
    photo?: { body: Blob; filename: string; contentType: string },
  ) => {
    setPicking(background);
    setDefault
      .mutateAsync({ background, photo })
      .catch((error: unknown) =>
        toast({ line: chatBackgroundErrorCopy(error) }),
      )
      .finally(() => setPicking(null));
  };

  const pick = (next: ChatBackgroundKey) => {
    if (refuseOffline()) return;
    if (next === "photo") {
      input.current?.click();
      return;
    }
    save(next);
  };

  return (
    <>
      {editable ? null : <ReadOnlyLine />}
      <section className="fr:flex fr:flex-col fr:gap-1">
        <Choices
          label={WORDS.background}
          value={picking ?? stored}
          options={CHAPTER_BACKGROUND_OPTIONS}
          editable={editable && !isOffline && !setDefault.isPending}
          onChange={pick}
        />
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {CHAT_BACKGROUND_PHOTO_NOTE}
        </p>
        {editable && stored === "photo" ? (
          <div className="fr:mt-2">
            <Button
              size="small"
              pending={setDefault.isPending}
              disabled={isOffline}
              onClick={() => pick("photo")}
            >
              {WORDS.replacePhoto}
            </Button>
          </div>
        ) : null}
        <input
          ref={input}
          type="file"
          hidden
          accept={acceptAttribute("image")}
          aria-label={WORDS.photo}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const inspected = inspectUploadFile("image", file);
            if (!inspected.ok) {
              toast({
                line:
                  inspected.reason === "size"
                    ? WORDS.photoTooLarge
                    : WORDS.photoWrongType,
              });
              return;
            }
            save("photo", {
              body: file,
              filename: file.name,
              contentType: inspected.contentType,
            });
          }}
        />
      </section>
      <Group>
        <Row
          title={season.label}
          meta={season.meta}
          trailing={
            <Switch
              label={season.label}
              checked={season.checked}
              disabled={season.disabled}
              onCheckedChange={season.onChange}
            />
          }
        />
      </Group>
    </>
  );
}
