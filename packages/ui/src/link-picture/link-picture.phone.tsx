import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { phoneLook } from "../look/phone";
import { linkPictureLook } from "./link-picture.look";
import type { LinkPictureProps } from "./link-picture.model";

const ui = phoneLook(linkPictureLook);

/** A link's picture, or its mark. */
export function LinkPicture({ src, mark }: LinkPictureProps) {
  if (src === undefined) return <View {...ui("tile")}>{mark}</View>;
  return (
    <View {...ui("picture")}>
      {src ? (
        <Image
          source={{ uri: src }}
          contentFit="cover"
          contentPosition="top"
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}
