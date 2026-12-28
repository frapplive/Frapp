"use client";

import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { Button } from "../button/button.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { UpvoteLook } from "./upvote.look";
import { UPVOTE_TRACK, upvoteDrawn, type UpvoteProps } from "./upvote.model";

const uiClass = webLook<UpvoteLook>("upvote");

/** Its name stays as it was, and `aria-pressed` says whether yours is on it. */
const says = ({ count, yours }: UpvoteProps) => ({
  "aria-label": `${WORDS.upvote}, ${upvoteDrawn({ count, yours }).counted}`,
  "aria-pressed": yours,
});

/** An upvote before a row's words, over the row's own press. */
export function UpvoteTile(props: UpvoteProps) {
  const { figure, word, yours } = upvoteDrawn(props);
  const live = yours ? undefined : "fill";
  return (
    <HoverWord word={word}>
      <button
        {...pressAttributes(UPVOTE_TRACK)}
        {...says(props)}
        type="button"
        onClick={props.onPress}
        className={uiClass(
          "frame",
          { yours, hover: live, press: live },
          `fr:relative fr:z-sticky fr:cursor-pointer fr:transition-colors ${FOCUS_CLASS}`,
        )}
      >
        <Symbol name="arrowUp" size="small" />
        <span className={uiClass("count", { yours })}>{figure}</span>
      </button>
    </HoverWord>
  );
}

/** The same upvote on the suggestion's own page. */
export function UpvoteButton(props: UpvoteProps) {
  const { figure, word, yours } = upvoteDrawn(props);
  return (
    <HoverWord word={word}>
      <Button
        label={figure}
        symbol="arrowUp"
        {...says(props)}
        track={UPVOTE_TRACK}
        variant={yours ? "quietOn" : "quiet"}
        onClick={props.onPress}
      />
    </HoverWord>
  );
}
