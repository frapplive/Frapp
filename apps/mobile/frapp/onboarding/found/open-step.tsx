import { StyleSheet, View } from "react-native";
import {
  houseInputFrom,
  useChannels,
  type House as HouseRead,
} from "@repo/hooks";
import { founderClassName, foundingChannelChips } from "@repo/hooks/founding";
import { FOUND_WORDS, JOIN_WORDS, isDirectChannel } from "@repo/validation";
import { space } from "../../theme";
import { Button } from "../../ui/button";
import { Chip } from "../../ui/chip";
import { Symbol } from "../../ui/symbol";
import { House } from "../house";
import { JoinHeading } from "../join/join-frame";
import { FoundFrame } from "./found-frame";

/** The seeded channels' names, in the order the list keeps them. */
export function channelNames(channels: unknown): string[] {
  if (!Array.isArray(channels)) return [];
  return (
    channels as { name?: unknown; type?: string; hidden?: boolean | null }[]
  )
    .filter(
      (channel) =>
        typeof channel.name === "string" &&
        !channel.hidden &&
        !isDirectChannel({ type: channel.type ?? "" }),
    )
    .map((channel) => channel.name as string);
}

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
  branding,
  house,
  dimmed = false,
  onBringThemIn,
  onLater,
}: {
  name: string;
  school: string;
  logoUrl: string | null;
  branding: Record<string, unknown>;
  /** The new chapter's house; undefined until it's read. */
  house: HouseRead | undefined;
  dimmed?: boolean;
  onBringThemIn: () => void;
  onLater: () => void;
}) {
  const channels = useChannels();
  const { chips, more } = foundingChannelChips(channelNames(channels.data));
  return (
    <FoundFrame
      dimmed={dimmed}
      label={FOUND_WORDS.openTitle(name)}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(name, school)}
          title={FOUND_WORDS.openTitle(name)}
          line={FOUND_WORDS.openLine(house ? founderClassName(house) : null)}
        />
      }
      house={(width) => (
        <House
          // Until the house is read, its outline: never a guessed room.
          input={house ? houseInputFrom(house) : null}
          state={house ? "arriving" : "blueprint"}
          width={width}
          chapter={{ name, branding, logoUrl }}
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
      foot={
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
