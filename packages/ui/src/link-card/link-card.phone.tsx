import { space, text } from "@repo/theme/phone";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { PlayMark } from "../play-mark/play-mark.phone";
import { touchReach } from "../touch/touch.phone";
import { linkCardLook } from "./link-card.look";
import {
  type LinkCardProps,
  type LinkCardVideo,
  pictureShape,
  videoShape,
} from "./link-card.model";

const ui = phoneLook(linkCardLook);
const SITE = text("small").lineHeight ?? 0;
const TITLE = text("meta", "semibold").lineHeight ?? 0;
/** Under a video's words the player starts, so they reach only what they lack. */
const wordsReach = (title: string | null) =>
  touchReach(SITE + (title ? space[0.5] + TITLE : 0));
type Holds = { onLongPress?: () => void };

/**
 * A message's link card (`spec/behavior/chat/README.md` § Link previews and
 * embeds): the site, the page's title, two lines about it and its picture, as
 * iMessage and WhatsApp preview a link. A tap opens the link; press and hold
 * is the row's.
 */
export function LinkCard({
  picture,
  video,
  onOpen,
  onLongPress,
  ...page
}: LinkCardProps & Holds & { onOpen: () => void }) {
  const press = {
    accessibilityRole: "link",
    accessibilityLabel: page.title ? `${page.title}, ${page.site}` : page.site,
    onPress: onOpen,
    onLongPress,
  } as const;
  const at = (part: "frame" | "words", pressed: boolean) =>
    ui(part, { press: pressed ? "down" : undefined });
  // A video's card is two controls side by side, the link and the player,
  // never one inside the other: a press around the player would take its taps
  // and hide its play button from a screen reader.
  if (video) {
    return (
      <View {...at("frame", false)}>
        <Pressable
          {...press}
          testID={at("words", false).testID}
          hitSlop={wordsReach(page.title)}
          style={({ pressed }) => at("words", pressed).style}
        >
          <Words {...page} />
        </Pressable>
        <Video {...video} onLongPress={onLongPress}>
          {picture}
        </Video>
      </View>
    );
  }
  const box = ui("picture");
  return (
    <Pressable
      {...press}
      testID={at("frame", false).testID}
      style={({ pressed }) => at("frame", pressed).style}
    >
      <Words {...page} />
      {picture === undefined ? null : (
        <View {...box} style={[box.style, pictureShape]}>
          {picture}
        </View>
      )}
    </Pressable>
  );
}

function Words({
  site,
  title,
  about,
}: Pick<LinkCardProps, "site" | "title" | "about">) {
  return (
    <>
      <Text {...ui("site")} numberOfLines={1}>
        {site}
      </Text>
      {title ? (
        <Text {...ui("title")} numberOfLines={2}>
          {title}
        </Text>
      ) : null}
      {about ? (
        <Text {...ui("about")} numberOfLines={2}>
          {about}
        </Text>
      ) : null}
    </>
  );
}

function Video({
  portrait,
  says,
  onPlay,
  player,
  onLongPress,
  children,
}: LinkCardVideo & Holds & { children?: ReactNode }) {
  const box = ui("picture");
  const style = [box.style, videoShape(portrait)];
  if (player) {
    // Claims the touch, so a tap on the player's controls never reaches the
    // row's own press and press-and-hold.
    return (
      <View {...box} style={style} onStartShouldSetResponder={() => true}>
        {player}
      </View>
    );
  }
  return (
    <Pressable
      {...box}
      accessibilityRole="button"
      accessibilityLabel={says}
      onPress={onPlay}
      onLongPress={onLongPress}
      style={style}
    >
      {children}
      <PlayMark />
    </Pressable>
  );
}
