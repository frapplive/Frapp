import { webLook } from "../look/web";
import type { LinkPictureLook } from "./link-picture.look";
import type { LinkPictureProps } from "./link-picture.model";

const uiClass = webLook<LinkPictureLook>("link-picture");

/** A link's picture, or its mark. */
export function LinkPicture({ src, mark }: LinkPictureProps) {
  if (src === undefined) return <span className={uiClass("tile")}>{mark}</span>;
  return (
    <span className={uiClass("picture")}>
      {src ? (
        // A signed address into private storage: no optimizer in front of it.
        <img
          src={src}
          alt=""
          decoding="async"
          className="fr:block fr:size-full fr:object-cover fr:object-top"
        />
      ) : null}
    </span>
  );
}
