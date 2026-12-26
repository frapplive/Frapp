import { Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { wide } from "../look/share";
import { decisionLook } from "./decision.look";
import { decisionRead, type DecisionProps } from "./decision.model";

const ui = phoneLook(decisionLook);

/** Something a meeting decided. What a press on a part does is the caller's. */
export function Decision(props: DecisionProps<ReturnType<typeof ui>>) {
  const { title, text, vote, remove, children } = props;
  const { picks, mark } = decisionRead(props);
  const fill = ui("fill", picks);
  return (
    <View {...ui("frame")}>
      <View {...ui("disc", picks)}>
        <Glyph {...mark} size="small" />
      </View>
      <View {...ui("body")}>
        {typeof title === "string" ? (
          <Text {...ui("title")}>{title}</Text>
        ) : (
          title(ui("title"))
        )}
        {typeof text === "function" ? (
          text(ui("text"))
        ) : text ? (
          <Text {...ui("text")}>{text}</Text>
        ) : null}
        {vote ? (
          <View {...ui("vote")}>
            {vote.share !== null ? (
              <View {...ui("track")}>
                <View
                  {...fill}
                  style={[fill.style, { width: wide(vote.share) }]}
                />
              </View>
            ) : null}
            <Text {...ui("count")}>{vote.words}</Text>
          </View>
        ) : null}
        {children ? <View {...ui("set")}>{children}</View> : null}
      </View>
      {remove?.(<Glyph name="cross" tone="page" />)}
    </View>
  );
}
