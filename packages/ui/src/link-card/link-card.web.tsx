import type { ReactNode } from "react";
import { FOCUS_CLASS, FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { PlayMark } from "../play-mark/play-mark.web";
import type { LinkCardLook } from "./link-card.look";
import {
  type LinkCardProps,
  type LinkCardVideo,
  pictureShape,
  videoShape,
} from "./link-card.model";

const uiClass = webLook<LinkCardLook>("link-card");
const OUT = { target: "_blank", rel: "noopener noreferrer" };
/** On a touch screen the whole card opens the link, as on the phone. */
const CARD_TARGET_CLASS =
  "fr:pointer-coarse:after:absolute fr:pointer-coarse:after:inset-0";
const TWO_LINES_CLASS = "fr:line-clamp-2 fr:break-words";

/**
 * A message's link card (`spec/behavior/chat/README.md` § Link previews and
 * embeds): the site's name, the page's title as the link, two lines about it
 * and its picture, as Slack and Discord unfurl a link. A video shows its
 * picture with a play mark, and a click swaps in the player in its place.
 */
export function LinkCard({
  href,
  site,
  title,
  about,
  picture,
  video,
}: LinkCardProps & { href: string }) {
  return (
    <div className={uiClass("frame", {}, "fr:relative")}>
      <div className={uiClass("site", {}, "fr:truncate")}>{site}</div>
      {title ? (
        <a
          href={href}
          {...OUT}
          className={uiClass(
            "title",
            { hover: "title" },
            `${TWO_LINES_CLASS} fr:underline-offset-2 ${CARD_TARGET_CLASS} ${FOCUS_CLASS}`,
          )}
        >
          {title}
        </a>
      ) : null}
      {about ? (
        <p className={uiClass("about", {}, TWO_LINES_CLASS)}>{about}</p>
      ) : null}
      {video ? (
        <Video {...video}>{picture}</Video>
      ) : picture === undefined ? null : (
        // The title is the link: this is only its picture.
        <a
          href={href}
          {...OUT}
          tabIndex={-1}
          aria-hidden="true"
          className={uiClass("picture")}
          style={pictureShape}
        >
          {picture}
        </a>
      )}
    </div>
  );
}

function Video({
  portrait,
  says,
  onPlay,
  player,
  children,
}: LinkCardVideo & { children?: ReactNode }) {
  const style = videoShape(portrait);
  if (player) {
    return (
      // Placed, so the player's own taps aren't the card's.
      <div className={uiClass("picture", {}, "fr:relative")} style={style}>
        {player}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onPlay}
      aria-label={says}
      className={uiClass(
        "picture",
        {},
        `fr:relative fr:cursor-pointer ${FOCUS_INSIDE_CLASS}`,
      )}
      style={style}
    >
      {children}
      <PlayMark />
    </button>
  );
}
