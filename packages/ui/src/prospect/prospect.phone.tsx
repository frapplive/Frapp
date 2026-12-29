import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { Rating } from "../rating/rating.phone";
import { prospectLook } from "./prospect.look";
import {
  openedProspectPicks,
  prospectCardPicks,
  stepsOf,
  type OpenedProspectProps,
  type ProspectCardProps,
  type ProspectFaceProps,
  type StageDotProps,
} from "./prospect.model";

const ui = phoneLook(prospectLook);

/** Theirs, round, in their stage's color: a row's. */
export function ProspectFace({ initials, color, small }: ProspectFaceProps) {
  const size = small ? "small" : undefined;
  return (
    <View {...ui("face", { color, size })}>
      <Text {...ui("faceWords", { size })}>{initials}</Text>
    </View>
  );
}

/** A stage, before its name. */
export function StageDot({ color }: StageDotProps) {
  return <View {...ui("dot", { color })} />;
}

/** Somebody who waits on you. What a press does is the caller's, around it. */
export function ProspectCard(props: ProspectCardProps) {
  const { initials, name, line, end } = props;
  const { color, size, line: late } = prospectCardPicks(props);
  return (
    <View {...ui("frame", { size })}>
      <View {...ui("stub", { color, size })}>
        <Text {...ui("initials", { size })}>{initials}</Text>
      </View>
      <View {...ui("body", { color, size })}>
        <View {...ui("words")}>
          <Text {...ui("name", { size })}>{name}</Text>
          {line ? (
            <Text {...ui("line", { size, line: late })}>{line}</Text>
          ) : null}
        </View>
        {end ? <View {...ui("end")}>{end}</View> : null}
      </View>
    </View>
  );
}

/** Who they are and how far they have come, over everything else on their page. */
export function OpenedProspect({
  initials,
  name,
  by,
  rating,
  track,
  stands,
  ...props
}: OpenedProspectProps) {
  const { color, cut, size, corner } = openedProspectPicks(props);
  const [side, main] = [ui("side", { color, size }), ui("main", { color })];
  return (
    <View {...ui("sheet")}>
      <View
        {...side}
        style={[side.style, cut && { backgroundColor: cut.stub }]}
      >
        <Text {...ui("sideWords", { size })}>{initials}</Text>
      </View>
      <View
        {...main}
        style={[
          main.style,
          cut && {
            backgroundColor: cut.near,
            experimental_backgroundImage: cut.light,
          },
        ]}
      >
        <View {...ui("head", { corner })}>
          <Text {...ui("title")} accessibilityRole="header">
            {name}
          </Text>
          {by ? <Text {...ui("by")}>{by}</Text> : null}
        </View>
        {rating ? <Rating {...rating} on="card" /> : null}
        {track
          ? (track.around ?? asDrawn)(
              <View {...ui("track")}>
                <View {...ui("steps")}>
                  {stepsOf(track).map((come, step) => (
                    <View
                      key={step}
                      {...ui("step", {
                        color,
                        step: come ? undefined : "ahead",
                      })}
                    />
                  ))}
                </View>
                <View {...ui("stages")}>
                  <View {...ui("stageNow")}>
                    <Text {...ui("stage")}>{track.stage}</Text>
                    {track.mark}
                  </View>
                  {track.next ? (
                    <Text {...ui("next")}>{track.next}</Text>
                  ) : null}
                </View>
              </View>,
            )
          : null}
        {stands ? <Text {...ui("stands")}>{stands}</Text> : null}
      </View>
      {props.menu ? <View {...ui("menu")}>{props.menu}</View> : null}
    </View>
  );
}
