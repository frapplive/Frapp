import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { noteLook } from "./note.look";
import { DRAWN, notePicks, type NoteProps } from "./note.model";

const ui = phoneLook(noteLook);

export { layOf, type NoteLay } from "./note.model";

/** What waits on somebody, as a note. What a press does is the caller's. */
export function Note(props: NoteProps) {
  const { title, line, box, lead } = props;
  const { clipped, ticked, state, line: late, ...paper } = notePicks(props);
  const { size } = paper;
  return (
    <View {...ui("frame", paper)}>
      <View {...ui("fold", { size })}>
        <Svg viewBox={DRAWN.fold.view} width="100%" height="100%">
          <Path d={DRAWN.fold.face} {...ui("foldFace", paper)} />
        </Svg>
      </View>
      {box ? (
        <View {...ui("box", { size })}>
          <Svg viewBox={DRAWN.box.view} width="100%" height="100%">
            <Path
              d={DRAWN.box.line}
              fill="none"
              strokeWidth={DRAWN.box.lineWidth}
              {...ui("boxLine")}
            />
            {ticked ? (
              <Path
                d={DRAWN.box.tick}
                fill="none"
                strokeWidth={DRAWN.box.tickWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                {...ui("tick")}
              />
            ) : null}
          </Svg>
        </View>
      ) : lead ? (
        <View {...ui("lead", { size })}>{lead}</View>
      ) : null}
      <View {...ui("words", { size, state })}>
        <Text
          {...ui("title", { size })}
          numberOfLines={size === "square" ? 3 : 2}
        >
          {title}
        </Text>
        {line ? (
          <Text {...ui("line", { size, line: late })} numberOfLines={2}>
            {line}
          </Text>
        ) : null}
      </View>
      {clipped ? (
        <View {...ui("clip")}>
          <Svg viewBox={DRAWN.clip.view} width="100%" height="100%">
            <Path
              d={DRAWN.clip.wire}
              fill="none"
              strokeWidth={DRAWN.clip.width}
              strokeLinecap="round"
              {...ui("clipWire")}
            />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}
