import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { SkeletonControl, SkeletonWords } from "../skeleton/skeleton.phone";
import { chatOfferLook } from "./chat-offer.look";
import {
  type ChatOffersComingProps,
  type ChatOffersProps,
  offerPicks,
} from "./chat-offer.model";

const ui = phoneLook(chatOfferLook);

/** What a card offers, one under another. */
export function ChatOffers({ offers }: ChatOffersProps) {
  return (
    <View {...ui("all")}>
      {offers.map(({ id, name, note, end }, at) => (
        <View key={id} {...ui("row", offerPicks(at))}>
          <View {...ui("words")}>
            {name === null ? (
              <SkeletonWords size="label" />
            ) : (
              <Text {...ui("name")}>{emojiText(name, "label")}</Text>
            )}
            {note ? <Text {...ui("note")}>{note}</Text> : null}
          </View>
          {end}
        </View>
      ))}
    </View>
  );
}

/** The same rows while they are read, so nothing moves as they land. */
export function ChatOffersComing({ label, ids }: ChatOffersComingProps) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <ChatOffers
        offers={ids.map((id) => ({
          id,
          name: null,
          end: <SkeletonControl size="small" width="pill" />,
        }))}
      />
    </View>
  );
}
