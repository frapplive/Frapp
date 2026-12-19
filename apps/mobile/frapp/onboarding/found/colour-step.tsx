import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { accentSwatchGroups, blueprintHouseInput } from "@repo/hooks";
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  foundingChapterName,
  foundingMarkChapter,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { color, radius, size, space } from "../../theme";
import { Button } from "../../ui/button";
import { AccentPreview, useAccent } from "../../ui/provider";
import { Symbol } from "../../ui/symbol";
import { House } from "../house";
import { JoinFrame, JoinHeading, PanelLine } from "../join/join-frame";
import { TermsLine } from "../join/sign-in-ways";
import { previewAccent } from "./found-accent";

/** The empty house the colour is tried on: dark rooms, nobody home yet. */
const DARK_HOUSE = blueprintHouseInput();

/**
 * The chapter's colour, on the phone (`mf1`): the house with its rooms
 * dark, the chapter's mark in the gable repainting the moment a swatch is
 * tapped (named and branded as the chapter will be, `foundingMarkChapter`), the organization's own colours first, then the rest. Add a logo
 * picks one now and sends it once the chapter exists (the logo routes act
 * on the active chapter). Open <chapter> makes it, with today's Terms line
 * under it: the press is the founder's acceptance (`foundChapterBody`).
 */
export function ColourStep({
  choice,
  logoUri,
  opening,
  error,
  onPick,
  onLogo,
  onRemoveLogo,
  onBack,
  onOpen,
}: {
  choice: FoundingChoice;
  /** The logo picked on the device, not yet sent. */
  logoUri: string | null;
  opening: boolean;
  error: string | null;
  onPick: (hex: string) => void;
  onLogo: () => void;
  onRemoveLogo: () => void;
  onBack: () => void;
  onOpen: () => void;
}) {
  const name = foundingChapterName(choice.identity);
  const base = useAccent();
  const accent = useMemo(
    () => previewAccent(choice.identity.colorAccent, base),
    [choice.identity.colorAccent, base],
  );
  const groups = accentSwatchGroups(
    choice.matchedOrgName ?? choice.identity.name,
  );
  const swatches = [...groups.organization, ...groups.more];
  const mark = foundingMarkChapter(choice);
  const picked = (swatch: AccentSwatch) =>
    swatch.hex.toLowerCase() === choice.identity.colorAccent.toLowerCase();

  return (
    <JoinFrame
      label={FOUND_WORDS.colourTitle(name)}
      keepHouse
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.colourTitle(name)}
        />
      }
      house={(width) => (
        <AccentPreview accent={accent}>
          <House
            input={DARK_HOUSE}
            state="lit"
            width={width}
            chapter={{ ...mark, logoUrl: logoUri }}
          />
        </AccentPreview>
      )}
      body={
        <>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={FOUND_WORDS.colourLabel}
            style={styles.swatches}
          >
            {swatches.map((swatch) => (
              <Swatch
                key={`${swatch.name}-${swatch.hex}`}
                swatch={swatch}
                picked={picked(swatch)}
                disabled={opening}
                onPick={() => onPick(swatch.hex)}
              />
            ))}
          </View>
          <View style={styles.logo}>
            <Button
              label={logoUri ? FOUND_WORDS.changeLogo : FOUND_WORDS.addLogo}
              symbol="photo"
              pending={opening}
              onPress={onLogo}
            />
            {logoUri ? (
              <Button
                variant="quietDanger"
                label={FOUND_WORDS.removeLogo}
                pending={opening}
                onPress={onRemoveLogo}
              />
            ) : null}
          </View>
        </>
      }
      panel={
        <>
          {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
          <Button
            track="colour-step: opening"
            wide
            variant="main"
            label={opening ? FOUND_WORDS.opening(name) : FOUND_WORDS.open(name)}
            pending={opening}
            onPress={onOpen}
          />
          {/* Today's Terms line; the founder's own words for it are Paul's,
              still to come. */}
          <TermsLine />
          <Button
            wide
            label={FOUND_WORDS.back}
            pending={opening}
            onPress={onBack}
          />
        </>
      }
    />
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
      accessibilityRole="radio"
      accessibilityLabel={swatch.name}
      accessibilityState={{ checked: picked, disabled }}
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
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[3],
  },
  swatchFrame: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.full,
    padding: space[0.5],
  },
  // The ring around the picked one: the frame's fill, showing past its colour.
  swatchPicked: { backgroundColor: color.text },
  swatchFill: {
    flex: 1,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { flexDirection: "row", justifyContent: "center", gap: space[2] },
});
