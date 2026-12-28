import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import type { ChatOfferLook } from "./chat-offer.look";
import { type ChatOffersProps, offerPicks } from "./chat-offer.model";

const uiClass = webLook<ChatOfferLook>("chat-offer");

/** What a card offers, one under another. */
export function ChatOffers({ offers }: ChatOffersProps) {
  return (
    <ul className={uiClass("all", {}, "fr:list-none")}>
      {offers.map(({ id, name, note, end }, at) => (
        <li key={id} className={uiClass("row", offerPicks(at))}>
          <div className={uiClass("words")}>
            <p className={uiClass("name", {}, "fr:break-words")}>
              <EmojiText text={name} />
            </p>
            {note ? <p className={uiClass("note")}>{note}</p> : null}
          </div>
          {end}
        </li>
      ))}
    </ul>
  );
}
