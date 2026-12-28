import { JOIN_WORDS } from "@repo/validation";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { webLook } from "../look/web";
import type { MovedInLook } from "./moved-in.look";
import type { MovedInProps } from "./moved-in.model";

const uiClass = webLook<MovedInLook>("moved-in");

/** "Jordan Reyes moved in": their face in a lit room, and the line. */
export function MovedInTile({ name, src }: MovedInProps) {
  return (
    <div className={uiClass("tile")}>
      <span className={uiClass("room")}>
        <Face name={name} src={src} size="small" />
      </span>
      <span className={uiClass("words")}>
        <EmojiText text={JOIN_WORDS.movedIn(name)} />
      </span>
    </div>
  );
}
