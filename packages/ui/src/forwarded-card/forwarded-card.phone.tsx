import { StyleSheet, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { forwardedCardLook } from "./forwarded-card.look";
import { bylineOf, type ForwardedCardProps } from "./forwarded-card.model";

const ui = phoneLook(forwardedCardLook);

/** A message sent on: whose it was, from where, and what it said. */
export function ForwardedCard({
  type,
  author,
  instead,
  files,
  children,
  ...from
}: ForwardedCardProps) {
  const rest = bylineOf(from);
  const said = ui("instead");
  return (
    <View {...ui("frame")}>
      <Text {...ui("type")}>{type}</Text>
      {instead ? (
        <Text {...said} style={[said.style, styles.slanted]}>
          {instead}
        </Text>
      ) : (
        <>
          <Text {...ui("byline")}>
            <Text {...ui("author")}>{emojiText(author, "meta")}</Text>
            {rest ? ` · ${rest}` : null}
          </Text>
          {children}
          {files ? <Text {...ui("files")}>{files}</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ slanted: { fontStyle: "italic" } });
