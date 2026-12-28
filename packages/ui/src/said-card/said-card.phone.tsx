import { size } from "@repo/theme/phone";
import { Text, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { saidCardLook } from "./said-card.look";
import { saidCardDrawn, type SaidCardProps } from "./said-card.model";

const ui = phoneLook(saidCardLook);

/** What someone said about something, in their own words. */
export function SaidCard(props: SaidCardProps) {
  const { title, holds, children } = props;
  const { quote, lines } = saidCardDrawn(props);
  const marginHorizontal = useOwnInset(size.screenInset);
  const frame = ui("frame", { holds, by: "touch" });
  return (
    <View
      testID={frame.testID}
      style={[frame.style, { marginHorizontal }]}
      accessibilityLabel={title}
    >
      <Text {...ui("title")}>{title}</Text>
      {quote ? <Text {...ui("quote")}>{quote}</Text> : null}
      {lines.map((line, at) => (
        <Text key={at} {...ui("line")}>
          {line}
        </Text>
      ))}
      {children}
    </View>
  );
}
