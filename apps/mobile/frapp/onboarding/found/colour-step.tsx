import { Pressable, StyleSheet, View } from "react-native";
import {
  accentSwatchGroups,
  FOUNDER_COUNTS,
  useStartStepReached,
  type RecordStartStep,
} from "@repo/hooks";
import type { AccentSwatch } from "@repo/hooks/chapter-identity";
import {
  foundingChapterName,
  foundingMarkChapter,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { color, radius, size, space } from "../../theme";
import { Button } from "../../ui/button";
import { Symbol } from "../../ui/symbol";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { TermsLine } from "../join/sign-in-ways";

/**
 * The chapter's colour, on the phone (`mf1`): the house with only
 * the founder home, its door, window and mark repainting the moment a swatch is
 * tapped (named and branded as the chapter will be, `foundingMarkChapter`), the organization's own colours first, then the rest. Add a logo
 * picks one now and sends it once the chapter exists (the logo routes act
 * on the active chapter). Open <chapter> makes it, with today's Terms line
 * under it: the press is the founder's acceptance (`foundChapterBody`). The
 * screen is gone the moment it is pressed, for the chapter being set up
 * (`setup-step.tsx`), so nothing here has a waiting look.
 */
export function ColourStep({
  choice,
  record,
  again,
  logoUri,
  onPick,
  onLogo,
  onRemoveLogo,
  onBack,
  onOpen,
}: {
  choice: FoundingChoice;
  record: RecordStartStep;
  /** Back from a try that failed: not a second arrival at the look. */
  again: boolean;
  /** The logo picked on the device, not yet sent. */
  logoUri: string | null;
  onPick: (hex: string) => void;
  onLogo: () => void;
  onRemoveLogo: () => void;
  onBack: () => void;
  onOpen: () => void;
}) {
  useStartStepReached(record, again ? null : { step: "choose-look" });
  const name = foundingChapterName(choice.identity);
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
        <House
          counts={FOUNDER_COUNTS}
          state="lit"
          width={width}
          chapter={{
            ...mark,
            logoUrl: logoUri,
            accent: choice.identity.colorAccent,
          }}
        />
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
                onPick={() => onPick(swatch.hex)}
              />
            ))}
          </View>
          <View style={styles.logo}>
            <Button
              label={logoUri ? FOUND_WORDS.changeLogo : FOUND_WORDS.addLogo}
              symbol="photo"
              onPress={onLogo}
            />
            {logoUri ? (
              <Button
                variant="quietDanger"
                label={FOUND_WORDS.removeLogo}
                onPress={onRemoveLogo}
              />
            ) : null}
          </View>
        </>
      }
      panel={
        <>
          <Button
            track="colour-step: opening"
            wide
            variant="main"
            label={FOUND_WORDS.open(name)}
            onPress={onOpen}
          />
          {/* Today's Terms line; the founder's own words for it are Paul's,
              still to come. */}
          <TermsLine />
          <Button
            wide
            label={FOUND_WORDS.back}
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
  onPick,
}: {
  swatch: AccentSwatch;
  picked: boolean;
  onPick: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={swatch.name}
      accessibilityState={{ checked: picked }}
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
