import { COMPOSER_WORDS, MESSAGE_WORDS } from "@repo/validation";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { PictureMark } from "../picture-mark/picture-mark.phone";
import { PlayMark } from "../play-mark/play-mark.phone";
import { pressTag } from "../press-name/press-name.phone";
import { UploadCover, UploadMark } from "../upload-cover/upload-cover.phone";
import { messageFilesLook } from "./message-files.look";
import {
  MESSAGE_FILE_PRESS,
  allPicks,
  gifPicks,
  type MessageFileProps,
  type MessageGifProps,
  type MessagePhotoProps,
  type OwnSide,
  photoSays,
  retryOf,
  wholeShape,
} from "./message-files.model";

export { type FileUpload, fileUpload } from "./message-files.model";

const ui = phoneLook(messageFilesLook);
const sideOf = (own: boolean) => (own ? "own" : undefined);

/** Everything that came with a message, under its words. */
export function MessageFiles({
  waiting = false,
  sending = false,
  children,
}: {
  /** Still being read: nothing for a screen reader yet. */
  waiting?: boolean;
  /** Still on its way. */
  sending?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      {...ui("all", allPicks(sending))}
      collapsable={false}
      accessibilityElementsHidden={waiting}
      importantForAccessibility={waiting ? "no-hide-descendants" : "auto"}
    >
      {children}
    </View>
  );
}

/** Its photos and videos, side by side and wrapping. */
export function MessagePhotos({
  own = false,
  children,
}: OwnSide & { children: ReactNode }) {
  return <View {...ui("photos", { side: sideOf(own) })}>{children}</View>;
}

/**
 * One photo or video (R6Chat): a square among several, or whole when it is
 * the only one. Only one that opens is a control: one that doesn't leaves the
 * row's touch alone, so a press and hold on a photo still on its way opens the
 * message's sheet.
 */
export function MessagePhoto({
  whole,
  video = false,
  length,
  name = "",
  upload,
  onOpen,
  onLongPress,
  children,
}: MessagePhotoProps & {
  name?: string;
  /** Without it, it can't be opened yet. */
  onOpen?: () => void;
  onLongPress?: () => void;
}) {
  const frame = ui("photo", { of: whole ? "whole" : "square" });
  const style = [frame.style, whole && wholeShape(whole)];
  const mark = length ? <PictureMark says="length" words={length} /> : null;
  if (!onOpen) {
    const retry = retryOf(upload);
    const drawn = (
      <>
        {children}
        {upload ? <UploadCover {...upload} /> : null}
        {mark}
      </>
    );
    if (!retry) {
      return (
        <View {...frame} style={style}>
          {drawn}
        </View>
      );
    }
    return (
      <Pressable
        {...frame}
        {...pressTag(MESSAGE_FILE_PRESS.retry)}
        accessibilityRole="button"
        accessibilityLabel={COMPOSER_WORDS.uploadFailed(name)}
        onPress={retry}
        onLongPress={onLongPress}
        style={style}
      >
        {drawn}
      </Pressable>
    );
  }
  return (
    <Pressable
      {...frame}
      {...pressTag(MESSAGE_FILE_PRESS[video ? "video" : "photo"])}
      accessibilityRole="imagebutton"
      accessibilityLabel={photoSays(name, { video, length })}
      onPress={onOpen}
      onLongPress={onLongPress}
      style={style}
    >
      {children}
      {video ? <PlayMark /> : null}
      {mark}
    </Pressable>
  );
}

/**
 * A message's GIF, at its own shape so the list doesn't jump as it loads. It
 * plays on sight unless the member holds GIFs still: then a tap plays it
 * until the next.
 */
export function MessageGif({
  edges,
  title,
  still,
  playing,
  own = false,
  sending = false,
  onToggle,
  onLongPress,
  children,
}: MessageGifProps &
  OwnSide & { onToggle: () => void; onLongPress?: () => void }) {
  const frame = ui("photo", gifPicks(own, sending));
  const hint = playing ? MESSAGE_WORDS.pauseGif : MESSAGE_WORDS.playGif;
  return (
    <Pressable
      {...frame}
      {...(still ? pressTag(MESSAGE_FILE_PRESS.gif) : {})}
      accessibilityRole={still ? "button" : "image"}
      accessibilityLabel={MESSAGE_WORDS.gif(title)}
      accessibilityHint={still ? hint : undefined}
      onPress={still ? onToggle : undefined}
      onLongPress={onLongPress}
      style={[frame.style, wholeShape(edges)]}
    >
      {children}
      {still && !playing ? (
        <PictureMark says="kind" words={MESSAGE_WORDS.gifBadge} />
      ) : null}
    </Pressable>
  );
}

/**
 * A file: its name and size. A tap opens it. While it goes up its symbol is a
 * ring, and one that didn't upload is tapped to try it again.
 */
export function MessageFile({
  name,
  size,
  upload,
  own = false,
  onOpen,
  onLongPress,
}: MessageFileProps &
  OwnSide & { onOpen?: () => void; onLongPress?: () => void }) {
  const at = (pressed: boolean) => {
    const file = ui("file", {
      side: sideOf(own),
      press: pressed ? "fill" : undefined,
    });
    return { ...file, style: [file.style, styles.room] };
  };
  if (!name) return <View {...at(false)} />;
  const says = (
    <>
      <UploadMark {...(upload ?? { shows: null, progress: 1 })} />
      <Text {...ui("name")} numberOfLines={1}>
        {name}
      </Text>
      {size ? <Text {...ui("size")}>{size}</Text> : null}
    </>
  );
  const retry = retryOf(upload);
  // The row's touch is left alone while there is nothing to press.
  if (upload && !retry) return <View {...at(false)}>{says}</View>;
  return (
    <Pressable
      {...pressTag(MESSAGE_FILE_PRESS[retry ? "retry" : "open"])}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={
        retry ? COMPOSER_WORDS.uploadFailed(name) : MESSAGE_WORDS.openLink(name)
      }
      onPress={retry ?? onOpen}
      onLongPress={onLongPress}
      style={({ pressed }) => at(pressed).style}
    >
      {says}
    </Pressable>
  );
}

/** They couldn't be read. */
export function FilesFailed({
  count,
  own = false,
}: OwnSide & { count: number }) {
  return (
    <Text {...ui("failed", { side: sideOf(own) })}>
      {MESSAGE_WORDS.filesFailed(count)}
    </Text>
  );
}

const styles = StyleSheet.create({ room: { maxWidth: "100%" } });
