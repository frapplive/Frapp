import { View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { photoSquareLook } from "./photo-square.look";
import { photoSquarePicks, type PhotoSquareProps } from "./photo-square.model";

const ui = phoneLook(photoSquareLook);

/** One photo cropped to a square. */
export function PhotoSquare({ picture, small, children }: PhotoSquareProps) {
  const frame = ui("frame", photoSquarePicks({ small }));
  return (
    <View {...frame}>
      {picture ?? <Symbol name="photo" tint={colorsOf(frame).color} />}
      {children}
    </View>
  );
}
