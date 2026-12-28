import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { chatOfferLook } from "./chat-offer.look";
import { type ChatOffersProps, offerPicks } from "./chat-offer.model";

const ui = phoneLook(chatOfferLook);

/** What a card offers, one under another. */
export function ChatOffers({ offers }: ChatOffersProps) {
  return (
    <View {...ui("all")}>
      {offers.map(({ id, name, note, end }, at) => (
        <View key={id} {...ui("row", offerPicks(at))}>
          <View {...ui("words")}>
            <Text {...ui("name")}>{emojiText(name, "label")}</Text>
            {note ? <Text {...ui("note")}>{note}</Text> : null}
          </View>
          {end}
        </View>
      ))}
    </View>
  );
}
