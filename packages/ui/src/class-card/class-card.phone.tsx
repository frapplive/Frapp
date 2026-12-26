import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { classCardLook } from "./class-card.look";
import { classCardPicks, type ClassCardProps } from "./class-card.model";

const ui = phoneLook(classCardLook);

/** A class. What a press does is the caller's, around it. */
export function ClassCard(props: ClassCardProps) {
  const { code, name, line } = props;
  const picks = classCardPicks(props);
  return (
    <View {...ui("frame")}>
      <View {...ui("band", picks)}>
        <Text {...ui("code")}>{code}</Text>
      </View>
      <View {...ui("body", picks)}>
        {name ? (
          <Text {...ui("name", { size: picks.size })}>{name}</Text>
        ) : null}
        <Text {...ui("line", { size: picks.size })}>{line}</Text>
      </View>
    </View>
  );
}
