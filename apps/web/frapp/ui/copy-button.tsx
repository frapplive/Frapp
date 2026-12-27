"use client";

import type { ComponentProps, ReactNode } from "react";
import { COPY_STATE_WORDS, type CopyShown } from "@repo/hooks/use-copy-state";
import { Button, type ButtonProps } from "./button";
import { useCopying } from "./copy";
import { IconButton } from "./icon-button";
import { S } from "./symbol";
import { errorToast } from "./toast";

/**
 * Copies one value beside where it shows (a member's email or phone
 * number, R8Member; Paul, 2026-12-03: "I'd love if I could copy the email
 * here"). The copy symbol turns into a check for two seconds and a screen
 * reader hears "Copied"; a clipboard that refuses says so in a toast with
 * how to do it by hand. An icon says Copy, so it carries no word.
 */
export function CopyButton({
  value,
  label,
  word,
  track,
  failed,
  icon = <S.copy aria-hidden="true" />,
  size = "small",
  surface,
}: {
  value: string;
  /** "Copy email". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /** The word on hover, when `label` names its thing too (`IconButton`). */
  word?: string;
  /** The toast's line when the clipboard refuses. */
  failed: string;
  /** The symbol at rest, where the thing copied has its own (a link). */
  icon?: ReactNode;
  size?: ComponentProps<typeof IconButton>["size"];
  surface?: ComponentProps<typeof IconButton>["surface"];
}) {
  const copying = useCopying();
  const copied = copying.shownFor("value") === "copied";
  const copy = () => {
    void copying
      .copy("value", () => value, track ?? word ?? label)
      .then((took) => {
        if (!took) errorToast({ line: failed, track: "copy-button: failed" });
      });
  };
  return (
    <>
      <IconButton
        size={size}
        surface={surface}
        label={copied ? COPY_STATE_WORDS.copied : label}
        word={copied ? undefined : word}
        track={track ?? word ?? label}
        onClick={copy}
      >
        {copied ? <S.check aria-hidden="true" /> : icon}
      </IconButton>
      <span role="status" className="fr:sr-only">
        {copied ? COPY_STATE_WORDS.copied : ""}
      </span>
    </>
  );
}

/**
 * A copy button with words ("Copy the link"), for a thing whose words a row
 * already carries. The button itself says how its press went: Copied with a
 * check for two seconds, or Couldn't copy in red until it is pressed again
 * (#8554). It keeps the width of its own words while it says so, so nothing
 * beside it moves. `shown` comes from the screen's `useCopying`, since a link
 * may be copied by the press that made it. The phone's twin:
 * `apps/mobile/frapp/ui/copy-button.tsx`.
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
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /** `small` in a row; the size of the button it stands beside elsewhere. */
  size?: ButtonProps["size"];
  shown: CopyShown | null;
  onCopy: () => void;
  /** What it copies is still being made or read. */
  pending?: boolean;
  unmet?: ButtonProps["unmet"];
}) {
  return (
    <>
      <Button
        size={size}
        pending={pending}
        unmet={unmet}
        variant={shown === "failed" ? "quietDanger" : "quiet"}
        track={track ?? label}
        onClick={onCopy}
      >
        {shown ? (
          <span className="fr:grid fr:place-items-center">
            <span
              aria-hidden="true"
              className="fr:invisible fr:col-start-1 fr:row-start-1"
            >
              {label}
            </span>
            <span className="fr:col-start-1 fr:row-start-1 fr:inline-flex fr:items-center fr:gap-1.5">
              {shown === "copied" ? (
                <S.check aria-hidden="true" className="fr:size-icon-small" />
              ) : null}
              {COPY_STATE_WORDS[shown]}
            </span>
          </span>
        ) : (
          label
        )}
      </Button>
      <span role="status" className="fr:sr-only">
        {shown ? COPY_STATE_WORDS[shown] : ""}
      </span>
    </>
  );
}
