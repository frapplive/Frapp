import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { type ComponentProps, useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Button } from "../button/button.phone";
import { useCopying } from "../copy/copy.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { errorToast } from "../toast/toast.phone";
import {
  type CopyButtonProps,
  copyWordsPicks,
  type CopyWordsButtonProps,
} from "./copy-button.model";

/**
 * Copies one value beside where it shows, such as a member's email or phone
 * number (Paul, 2026-12-03). The copy symbol turns into a check for two
 * seconds and a screen reader hears "Copied"; a clipboard that refuses says so
 * in a toast with how to do it by hand. An icon says Copy, so it carries no
 * word.
 */
export function CopyButton({
  value,
  label,
  track = label,
  failed,
  symbol = "copy",
  size = "small",
  surface,
}: CopyButtonProps & Pick<ComponentProps<typeof IconButton>, "size">) {
  const copying = useCopying();
  const copied = copying.shownFor("value") === "copied";
  const copy = () => {
    void copying
      .copy("value", () => value, track)
      .then((took) => {
        if (took)
          AccessibilityInfo.announceForAccessibility?.(COPY_STATE_WORDS.copied);
        else errorToast({ line: failed, track: "copy-button: failed" });
      });
  };
  return (
    <IconButton
      size={size}
      surface={surface}
      symbol={copied ? "check" : symbol}
      label={copied ? COPY_STATE_WORDS.copied : label}
      track={track}
      onPress={copy}
    />
  );
}

/**
 * A copy button with words ("Copy the link"), for a thing whose words a row
 * already carries. The button itself says how its press went: Copied with a
 * check for two seconds, or Couldn't copy in red until it is pressed again,
 * since a toast at the top of the screen is easy to miss from a sheet at its
 * foot (#8554). It keeps the width of its own words while it says so, so
 * nothing beside it moves.
 */
export function CopyWordsButton({
  onCopy,
  size = "small",
  ...said
}: Omit<CopyWordsButtonProps, "size"> &
  Pick<ComponentProps<typeof Button>, "size">) {
  const { shown } = said;
  useEffect(() => {
    if (shown)
      AccessibilityInfo.announceForAccessibility?.(COPY_STATE_WORDS[shown]);
  }, [shown]);
  const [width, setWidth] = useState(0);
  return (
    <View
      style={shown ? { minWidth: width } : null}
      onLayout={(event) => {
        if (!shown) setWidth(event.nativeEvent.layout.width);
      }}
    >
      <Button {...copyWordsPicks(said)} size={size} onPress={onCopy} />
    </View>
  );
}
