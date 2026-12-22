import { StyleSheet, View } from "react-native";
import {
  houseCountsFrom,
  useChannels,
  type House as HouseRead,
} from "@repo/hooks";
import {
  founderClassName,
  foundingChannelChips,
  foundingChannelNames,
} from "@repo/hooks/founding";
import { FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { space } from "../../theme";
import { Button } from "../../ui/button";
import { Chip } from "../../ui/chip";
import { Symbol } from "../../ui/symbol";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";

/**
 * The chapter is open, on the phone (`mf2`): the house builds, the
 * founder's room lit first with its ring, then the channels the chapter
 * starts with and Bring them in. Later goes into the app. While Bring them
 * in is open this screen sits dimmed under its sheet (`dimmed`).
 */
export function OpenStep({
  name,
  school,
  logoUrl,
  mark,
  house,
  dimmed = false,
  onBringThemIn,
  onLater,
}: {
  name: string;
  school: string;
  logoUrl: string | null;
  /**
   * The mark's chapter, as `chapters.name` will name it
   * (`foundingMarkChapter`); `name` is the headings' own.
   */
  mark: { name: string; branding: Record<string, unknown> };
  /** The new chapter's house; undefined until it's read. */
  house: HouseRead | undefined;
  dimmed?: boolean;
  onBringThemIn: () => void;
  onLater: () => void;
}) {
  const channels = useChannels();
  const { chips, more } = foundingChannelChips(
    foundingChannelNames(channels.data),
  );
  return (
    <JoinFrame
      dimmed={dimmed}
      label={FOUND_WORDS.openTitle(name)}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(name, school)}
          title={FOUND_WORDS.openTitle(name)}
          line={FOUND_WORDS.openLine(house ? founderClassName(house) : null)}
        />
      }
      house={(width, height) => (
        <House
          // Until the house is read, an empty one: never a guessed window.
          counts={house ? houseCountsFrom(house) : null}
          state={house ? "arriving" : "empty"}
          width={width}
          height={height}
          chapter={{ ...mark, logoUrl }}
        />
      )}
      body={
        chips.length > 0 ? (
          <View style={styles.chips}>
            {chips.map((chip) => (
              <Chip
                key={chip}
                label={chip}
                lead={<Symbol name="channel" size="small" />}
              />
            ))}
            {more > 0 ? <Chip label={FOUND_WORDS.moreChannels(more)} /> : null}
          </View>
        ) : null
      }
      panel={
        <>
          <Button
            wide
            variant="main"
            label={FOUND_WORDS.bringThemIn}
            onPress={onBringThemIn}
          />
          <Button
            wide
            variant="quiet"
            label={FOUND_WORDS.later}
            onPress={onLater}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
});
