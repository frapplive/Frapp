"use client";

import { useState, type ReactNode } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  accentColorName,
  useUpdateChapter,
  type ChapterProfileSettings,
} from "@repo/hooks";
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  chapterProfileFieldSave,
  useAccentPicker,
} from "@repo/hooks/chapter-profile-model";
import {
  chapterMarkValue,
  type ChapterProfileFields,
} from "@repo/hooks/chapter-tab";
import { settingMark } from "@repo/hooks/settings-search";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { useWindowEscape } from "../ui/pane-frame";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { FOCUS_CLASS, FOCUS_ON_END_CLASS } from "@repo/ui/web/focus";
import { LockedValue } from "@repo/ui/web/locked";
import { PickerPill } from "@repo/ui/web/picker-pill";
import { Plate, PlateRow } from "@repo/ui/web/plate";
import { Popover } from "@repo/ui/web/popover";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Swatch } from "@repo/ui/web/swatch";
import { EditBadge } from "@repo/ui/web/edit-badge";
import { tellAs } from "@repo/ui/web/toast";
import { SavedField, SavedOnPlate } from "./saved-field";

const say = tellAs("profile-plate: line");

/**
 * The chapter, or a council, on a card of its own color: its mark and its
 * name, then what its page says of it (`children`), and the color itself,
 * each changed where it stands. The phone's is
 * `apps/mobile/frapp/settings/profile-plate.tsx`.
 */
export function ProfilePlate({
  settings,
  profile,
  name,
  colorOpen,
  onMark,
  children,
}: {
  settings: ChapterProfileSettings;
  profile: ChapterProfileFields;
  /** What its name is called aloud, and the most it can hold. */
  name: { label: string; max: number };
  /** Opened at its colors: a search for the color lands there. */
  colorOpen: boolean;
  onMark: () => void;
  children: ReactNode;
}) {
  const update = useUpdateChapter();
  const { isOffline } = useNetwork();
  const accent = useAccentPicker({ settings, update, isOffline, say });
  const [picking, setPicking] = useState(colorOpen);
  // Closed by the Escape pressed in Custom color, its colors would save what
  // was typed: a field that goes away is a field that was left.
  const escape = useWindowEscape();
  const locked = !settings.canEditProfile;
  const save = chapterProfileFieldSave(update);
  const swatch = (
    <span
      aria-hidden="true"
      className="fr:size-icon-small fr:shrink-0 fr:rounded-full fr:border fr:border-paper-print"
      // It shows the color the row names, as stored: ringed, or a dark one
      // is lost on the pill.
      style={{ backgroundColor: accent.shown }}
    />
  );
  return (
    <Plate
      color={accent.shown}
      writing={!locked}
      lead={
        <MarkButton settings={settings} shown={accent.shown} onOpen={onMark} />
      }
      name={(atClass) => (
        <div {...settingMark("chapter-name")} className="fr:flex">
          <SavedOnPlate
            at={atClass}
            checkAt="end"
            label={name.label}
            value={profile.name}
            required
            maxLength={name.max}
            disabled={isOffline}
            locked={locked}
            onSave={save("name")}
          />
        </div>
      )}
    >
      {children}
      <PlateRow label={WORDS.color}>
        <span
          {...settingMark("accent")}
          className="fr:flex fr:items-center fr:gap-2"
        >
          {locked ? (
            <>
              {swatch}
              <LockedValue>{accent.shownName}</LockedValue>
            </>
          ) : (
            <Popover
              open={picking}
              onOpenChange={setPicking}
              {...escape}
              align="end"
              label={WORDS.color}
              trigger={
                <PickerPill
                  label={WORDS.color}
                  shown={accentColorName(accent.shown, settings.orgName)}
                  lead={swatch}
                  disabled={isOffline}
                  aria-haspopup="dialog"
                />
              }
            >
              <Colors accent={accent} />
            </Popover>
          )}
        </span>
      </PlateRow>
    </Plate>
  );
}

/** Its mark, which opens the page that changes it. */
function MarkButton({
  settings,
  shown,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  shown: string;
  onOpen: () => void;
}) {
  const { name, logoUrl, branding } = settings;
  return (
    <button
      type="button"
      aria-label={`${WORDS.mark}, ${chapterMarkValue({ logoUrl, branding, name })}`}
      onClick={onOpen}
      className={`fr:relative fr:shrink-0 fr:cursor-pointer fr:rounded-group fr:border-0 fr:bg-transparent fr:p-0 ${FOCUS_ON_END_CLASS}`}
    >
      <ChapterMark
        size="page"
        on={shown}
        name={name}
        logoUrl={logoUrl}
        branding={branding}
        // Its letters are the config's to say, and it isn't read yet.
        text={settings.configQuery.isLoading ? "" : undefined}
      />
      {settings.canManage || settings.canEditProfile ? (
        <EditBadge as="paper" />
      ) : null}
    </button>
  );
}

/** The colors to pick from, the organization's own first, then a typed one. */
function Colors({ accent }: { accent: ReturnType<typeof useAccentPicker> }) {
  return (
    <>
      {accent.groups.map(({ title, swatches }) => (
        <section key={title ?? "all"} className="fr:flex fr:flex-col fr:gap-1">
          {title ? <SectionHeader title={title} /> : null}
          <div
            role="group"
            aria-label={title ?? WORDS.color}
            className="fr:flex fr:flex-wrap fr:gap-2"
          >
            {swatches.map((swatch) => (
              <ColorPick
                key={`${swatch.name}-${swatch.hex}`}
                swatch={swatch}
                picked={accent.picked(swatch)}
                disabled={!accent.editable}
                onPick={() => accent.pick(swatch.hex)}
              />
            ))}
          </div>
        </section>
      ))}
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
function ColorPick({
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
      className={cn(
        "fr:rounded-full fr:disabled:cursor-default fr:disabled:opacity-disabled",
        FOCUS_CLASS,
      )}
    >
      <Swatch hex={swatch.hex} picked={picked} as="ticked" />
    </button>
  );
}
