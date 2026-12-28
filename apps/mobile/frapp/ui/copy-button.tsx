import { type ComponentProps, useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { COPY_STATE_WORDS, type CopyShown } from "@repo/hooks/use-copy-state";
import { Button, type ButtonProps } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useCopying } from "./copy";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Copies one value beside where it shows (a member's email or phone number,
 * R8Phones' member page; Paul, 2026-12-03: "I'd love if I could copy the
 * email here"). Web's `ui/copy-button.tsx` on the phone: the copy symbol
 * turns into a check for two seconds and a screen reader hears "Copied"; a
 * clipboard that refuses says so in a toast with how to do it by hand. An
 * icon says Copy, so it carries no word.
 */
export function CopyButton({
  value,
  label,
  track,
  failed,
  symbol = "copy",
  size = "small",
  surface,
}: {
  value: string;
  /** "Copy email". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** The toast's line when the clipboard refuses. */
  failed: string;
  /** The symbol at rest, where the thing copied has its own (a link). */
  symbol?: ComponentProps<typeof IconButton>["symbol"];
  size?: ComponentProps<typeof IconButton>["size"];
  surface?: ComponentProps<typeof IconButton>["surface"];
}) {
  const copying = useCopying();
  const copied = copying.shownFor("value") === "copied";
  const copy = () => {
    void copying
      .copy("value", () => value, track ?? label)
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
      track={track ?? label}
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
 * nothing beside it moves. `shown` comes from the screen's `useCopying`,
 * since a link may be copied by the press that made it. Web's twin:
 * `apps/web/frapp/ui/copy-button.tsx`.
 */
export function CopyWordsButton({
  label,
  track,
  size = "small",
  shown,
  onCopy,
  pending,
  unmet,
}: {
  /** "Copy the link". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** `small` in a row; the size of the button it stands beside elsewhere. */
  size?: ButtonProps["size"];
  shown: CopyShown | null;
  onCopy: () => void;
  /** What it copies is still being made or read. */
  pending?: boolean;
  unmet?: ButtonProps["unmet"];
}) {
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
      <Button
        size={size}
        variant={shown === "failed" ? "quietDanger" : "quiet"}
        symbol={shown === "copied" ? "check" : undefined}
        label={shown ? COPY_STATE_WORDS[shown] : label}
        track={track ?? label}
        pending={pending}
        unmet={unmet}
        onPress={onCopy}
      />
    </View>
  );
}
