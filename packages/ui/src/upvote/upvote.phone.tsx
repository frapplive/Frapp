import { Pressable, Text } from "react-native";
import { Button } from "../button/button.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { upvoteLook } from "./upvote.look";
import { UPVOTE_TRACK, upvoteDrawn, type UpvoteProps } from "./upvote.model";

const useLook = chapterLook(upvoteLook);

/** An upvote before a row's words (`Row`'s `leadControl`). */
export function UpvoteTile(props: UpvoteProps) {
  const ui = useLook();
  const { figure, counted, word, yours } = upvoteDrawn(props);
  const at = (pressed: boolean) =>
    ui("frame", {
      by: "touch",
      yours,
      press: pressed ? "fill" : undefined,
    });
  const rest = at(false);
  return (
    <Pressable
      {...pressTag(UPVOTE_TRACK)}
      testID={rest.testID}
      accessibilityRole="button"
      accessibilityLabel={`${word}, ${counted}`}
      accessibilityState={{ selected: props.yours }}
      onPress={props.onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Symbol name="arrowUp" size="small" tint={colorsOf(rest).color} />
      <Text {...ui("count", { yours })}>{figure}</Text>
    </Pressable>
  );
}

/** The same upvote on the suggestion's own screen. */
export function UpvoteButton(props: UpvoteProps) {
  const { figure, counted, word, yours } = upvoteDrawn(props);
  return (
    <Button
      variant={yours ? "quietOn" : "quiet"}
      symbol="arrowUp"
      label={figure}
      says={`${word}, ${counted}`}
      track={UPVOTE_TRACK}
      onPress={props.onPress}
    />
  );
}
