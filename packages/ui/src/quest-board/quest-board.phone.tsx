import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { questBoardLook } from "./quest-board.look";
import {
  questDigits,
  questTilt,
  type QuestBoardProps,
  type QuestNoticeProps,
} from "./quest-board.model";

const ui = phoneLook(questBoardLook);

/** The wooden board the notices hang on. */
export function QuestBoard({ title, children }: QuestBoardProps) {
  return (
    <View {...ui("board")}>
      <Text {...ui("sign")} accessibilityRole="header">
        {title}
      </Text>
      <View {...ui("notices")}>{children}</View>
    </View>
  );
}

/** One bounty, pinned to the board. */
export function QuestNotice({
  wanted,
  title,
  facts,
  points,
  state,
  place,
  spoken,
  children,
}: QuestNoticeProps) {
  return (
    <View {...ui("notice")}>
      <View {...ui("paper", { tilt: questTilt(place) })}>
        <View {...ui("nail")} />
        <View {...ui("says")} accessible accessibilityLabel={spoken}>
          <Text {...ui("wanted")}>{wanted}</Text>
          <Text {...ui("title")}>{title}</Text>
          {facts ? <Text {...ui("facts")}>{facts}</Text> : null}
          <View {...ui("seal")}>
            <Text
              {...ui("points", { digits: questDigits(points) })}
              numberOfLines={1}
            >
              {points}
            </Text>
          </View>
          {state ? <Text {...ui("state")}>{state}</Text> : null}
        </View>
      </View>
      {children ? <View {...ui("actions")}>{children}</View> : null}
    </View>
  );
}
