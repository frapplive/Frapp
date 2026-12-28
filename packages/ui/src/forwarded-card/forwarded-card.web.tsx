import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import type { ForwardedCardLook } from "./forwarded-card.look";
import { bylineOf, type ForwardedCardProps } from "./forwarded-card.model";

const uiClass = webLook<ForwardedCardLook>("forwarded-card");

/** A message sent on: whose it was, from where, and what it said. */
export function ForwardedCard({
  type,
  author,
  instead,
  files,
  children,
  ...from
}: ForwardedCardProps) {
  const rest = bylineOf(from);
  return (
    <div className={uiClass("frame")}>
      <p className={uiClass("type")}>{type}</p>
      {instead ? (
        <p className={uiClass("instead", {}, "fr:italic")}>{instead}</p>
      ) : (
        <>
          <p className={uiClass("byline", {}, "fr:break-words")}>
            <span className={uiClass("author")}>
              <EmojiText text={author} />
            </span>
            {rest ? ` · ${rest}` : null}
          </p>
          {children}
          {files ? <p className={uiClass("files")}>{files}</p> : null}
        </>
      )}
    </div>
  );
}
