import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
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
import { settingTestId } from "@repo/hooks/settings-search";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, radius, size, space } from "@repo/theme/phone";
import { useConnection } from "@/lib/connection/use-connection";
import { ChapterMark } from "../shell/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { LockedValue } from "@repo/ui/phone/locked";
import { PickerPill } from "@repo/ui/phone/picker-pill";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { SavedField, SavedOnPlate } from "./saved-field";

const say = tellAs("profile-plate: line");

/**
 * The chapter on a card of its own color: its mark and its name, then its
 * school, its donation link and the color itself, each changed where it
 * stands. Web's is `apps/web/frapp/settings/profile-plate.tsx`.
 */
export function ProfilePlate({
  settings,
  profile,
  colorOpen,
  onMark,
}: {
  settings: ChapterProfileSettings;
  profile: ChapterProfileFields;
  /** Opened at its colors: a search for the color lands there. */
  colorOpen: boolean;
  onMark: () => void;
}) {
  const update = useUpdateChapter();
  const { isOffline } = useConnection();
  const accent = useAccentPicker({ settings, update, isOffline, say });
  const [picking, setPicking] = useState(colorOpen);
  const locked = !settings.canEditProfile;
  const save = chapterProfileFieldSave(profile, update);
  const swatch = (
    <View style={[styles.swatch, { backgroundColor: accent.shown }]} />
  );
  return (
    <AtInset>
      <Plate
        color={accent.shown}
        writing={!locked}
        lead={
          <MarkButton
            settings={settings}
            shown={accent.shown}
            onOpen={onMark}
          />
        }
        name={(at) => (
          <View testID={settingTestId("chapter-name")}>
            <SavedOnPlate
              at={at}
              role="displaySmall"
              checkAt="end"
              label={WORDS.name}
              value={profile.name}
              required
              maxLength={CHAPTER_NAME_MAX_LENGTH}
              disabled={isOffline}
              locked={locked}
              onSave={save("name")}
            />
          </View>
        )}
      >
        <PlateRow
          label={WORDS.university}
          value={(at) => (
            <View style={styles.fills} testID={settingTestId("university")}>
              <SavedOnPlate
                at={at}
                role="bodyLarge"
                label={WORDS.university}
                value={profile.university}
                maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
                disabled={isOffline}
                locked={locked}
                onSave={save("university")}
              />
            </View>
          )}
        />
        <PlateRow
          label={WORDS.donationLink}
          value={(at) => (
            <View style={styles.fills} testID={settingTestId("donation-link")}>
              <SavedOnPlate
                at={at}
                role="bodyLarge"
                label={WORDS.donationLink}
                placeholder={WORDS.addDonationLink}
                // Nothing can clear a link yet: blank puts it back.
                required
                value={profile.donation_url}
                keyboardType="url"
                disabled={isOffline}
                locked={locked}
                onSave={save("donation_url")}
              />
            </View>
          )}
        />
        <PlateRow label={WORDS.color}>
          <View testID={settingTestId("accent")} style={styles.colour}>
            {locked ? (
              <>
                {swatch}
                <LockedValue>{accent.shownName}</LockedValue>
              </>
            ) : (
              <PickerPill
                size="small"
                label={WORDS.color}
                shown={accentColorName(accent.shown, settings.orgName)}
                lead={swatch}
                held={picking}
                disabled={isOffline}
                onPress={() => setPicking(true)}
              />
            )}
          </View>
        </PlateRow>
      </Plate>
      <Sheet
        open={picking && !locked}
        onClose={() => setPicking(false)}
        title={WORDS.color}
      >
        <Colors accent={accent} />
      </Sheet>
    </AtInset>
  );
}

/** The chapter's mark, which opens the page that changes it. */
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${WORDS.mark}, ${chapterMarkValue({ logoUrl, branding, name })}`}
      onPress={onOpen}
    >
      <ChapterMark
        size="large"
        on={shown}
        name={name}
        logoUrl={logoUrl}
        branding={branding}
        // Its letters are the config's to say, and it isn't read yet.
        text={settings.configQuery.isLoading ? "" : undefined}
      />
      {settings.canManage || settings.canEditProfile ? (
        <View style={styles.pencil}>
          <Symbol name="edit" size="small" tint={paper.ink} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The colors to pick from, the organization's own first, then a typed one. */
function Colors({ accent }: { accent: ReturnType<typeof useAccentPicker> }) {
  return (
    <View style={styles.colors}>
      {accent.groups.map(({ title, swatches }) => (
        <View key={title ?? "all"}>
          {title ? <SectionHeader title={title} /> : null}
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
      ))}
      <SavedField
        label={WORDS.customColor}
        value={accent.shown}
        maxLength={7}
        disabled={!accent.editable}
        check={accent.checkCustom}
        onSave={accent.saveCustom}
      />
    </View>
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

const styles = StyleSheet.create({
  fills: { flex: 1 },
  colour: { flexDirection: "row", alignItems: "center", gap: space[2] },
  swatch: {
    width: size.iconSmall,
    height: size.iconSmall,
    borderRadius: radius.full,
    // Ringed, or a dark color is lost on the pill.
    borderWidth: 1,
    borderColor: paper.print,
  },
  // Over the mark's corner, as a face's status is.
  pencil: {
    position: "absolute",
    right: -space[1.5],
    bottom: -space[1.5],
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: paper.print,
  },
  colors: { gap: space[4] },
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
