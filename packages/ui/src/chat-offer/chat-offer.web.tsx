import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import { SkeletonControl, SkeletonWords } from "../skeleton/skeleton.web";
import type { ChatOfferLook } from "./chat-offer.look";
import {
  type ChatOffersComingProps,
  type ChatOffersProps,
  offerPicks,
} from "./chat-offer.model";

const uiClass = webLook<ChatOfferLook>("chat-offer");

/** What a card offers, one under another. */
export function ChatOffers({ offers }: ChatOffersProps) {
  return (
    <ul className={uiClass("all", {}, "fr:list-none")}>
      {offers.map(({ id, name, note, end }, at) => (
        <li key={id} className={uiClass("row", offerPicks(at))}>
          <div className={uiClass("words")}>
            {name === null ? (
              <SkeletonWords size="label" />
            ) : (
              <p className={uiClass("name", {}, "fr:break-words")}>
                <EmojiText text={name} />
              </p>
            )}
            {note ? <p className={uiClass("note")}>{note}</p> : null}
          </div>
          {end}
        </li>
      ))}
    </ul>
  );
}

/** The same rows while they are read, so nothing moves as they land. */
export function ChatOffersComing({ label, ids }: ChatOffersComingProps) {
  return (
    <div role="status" aria-label={label} aria-busy="true">
      <ChatOffers
        offers={ids.map((id) => ({
          id,
          name: null,
          end: <SkeletonControl size="small" width="pill" />,
        }))}
      />
    </div>
  );
}
