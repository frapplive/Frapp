import { webLook } from "../look/web";
import type { DetailLook } from "./detail.look";
import { detailKey, type DetailsProps } from "./detail.model";

const uiClass = webLook<DetailLook>("detail");
const WORDS_CLASS = "fr:break-words fr:whitespace-pre-wrap";

/** What else a card says of what it is. */
export function Details({ details, on }: DetailsProps) {
  return (
    <span className={uiClass("row")}>
      {details.map((detail) => {
        const { icon, words, was, now, long } = detail;
        return (
          <span
            key={detailKey(detail)}
            className={uiClass("item", { read: long ? "long" : undefined })}
          >
            {icon}
            <span className={uiClass("said")}>
              {words ? (
                <span className={uiClass("words", { on }, WORDS_CLASS)}>
                  {words}
                </span>
              ) : null}
              {was ? (
                <s className={uiClass("was", { on }, WORDS_CLASS)}>{was}</s>
              ) : null}
              {now ? (
                <span className={uiClass("now", {}, WORDS_CLASS)}>{now}</span>
              ) : null}
            </span>
          </span>
        );
      })}
    </span>
  );
}
