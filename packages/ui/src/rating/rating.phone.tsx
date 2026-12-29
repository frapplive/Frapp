import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { ratingLook } from "./rating.look";
import { STAR, STAR_BOX, type RatingProps } from "./rating.model";

const ui = phoneLook(ratingLook);

/** What the chapter rates someone. */
export function Rating({ average, from, on, label }: RatingProps) {
  return (
    <View
      accessible={label ? true : undefined}
      accessibilityLabel={label}
      {...ui("frame", { on })}
      collapsable={false}
    >
      {average ? (
        <>
          <Svg viewBox={STAR_BOX} {...ui("star", { on })}>
            <Path d={STAR} {...ui("shape", { on })} />
          </Svg>
          <Text {...ui("average", { on })}>{average}</Text>
        </>
      ) : null}
      {from ? <Text {...ui("from", { on })}>{from}</Text> : null}
    </View>
  );
}
