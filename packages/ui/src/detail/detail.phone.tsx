import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { detailLook } from "./detail.look";
import { detailKey, type DetailsProps } from "./detail.model";

const ui = phoneLook(detailLook);

/** What else a card says of what it is. */
export function Details({ details }: DetailsProps) {
  return (
    <View {...ui("row")}>
      {details.map((detail) => {
        const { icon, words, was, now, long } = detail;
        return (
          <View
            key={detailKey(detail)}
            {...ui("item", { read: long ? "long" : undefined })}
          >
            {icon}
            {words ? <Text {...ui("words")}>{words}</Text> : null}
            {was ? <Text {...ui("was")}>{was}</Text> : null}
            {now ? <Text {...ui("now")}>{now}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}
