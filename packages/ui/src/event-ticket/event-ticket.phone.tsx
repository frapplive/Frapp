import { Text, View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { Picture } from "../drawing/drawing.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { eventTicketLook } from "./event-ticket.look";
import {
  eventTicketPicks,
  TEAR_ACROSS,
  wide,
  type EventTicketProps,
} from "./event-ticket.model";

const ui = phoneLook(eventTicketLook);
type At = ReturnType<typeof ui>;

/** An event's ticket, opened. What a press on a part does is the caller's. */
export function EventTicket(props: EventTicketProps<At>) {
  const { name, picture, menu, day, time, place, count, mark, labels } = props;
  const { about, foot, readers, children, around = {} } = props;
  const { color, corner, field } = eventTicketPicks(props);
  const said = count === "coming" ? null : count;
  const fill = ui("fill");
  return (
    <View {...ui("frame")}>
      <View {...ui("top")}>
        <View {...ui("end", { color, corner })}>
          <View {...ui("nameBox", { field })}>
            {typeof name === "string" ? (
              <Text {...ui("name")} accessibilityRole="header">
                {name}
              </Text>
            ) : (
              name(ui("name"))
            )}
          </View>
        </View>
        <View {...ui("tear")}>
          <Bite side="left" color={color} />
          <View {...ui("seam")}>
            <Svg {...ui("line")}>
              <Rect width="100%" height="50%" {...ui("tearEnd", { color })} />
              <Rect y="50%" width="100%" height="50%" {...ui("tearSheet")} />
              <Line
                y1="50%"
                y2="50%"
                x2="100%"
                strokeWidth={2}
                strokeDasharray={TEAR_ACROSS.holes}
                {...ui("holes")}
              />
            </Svg>
          </View>
          <Bite side="right" color={color} />
        </View>
        {picture ? (
          <View {...ui("picture", { corner })} pointerEvents="none">
            <Picture name={picture} {...ui("art")} />
          </View>
        ) : null}
        {menu ? <View {...ui("menu")}>{menu}</View> : null}
      </View>
      <View {...ui("sheet")}>
        {day || time || place ? (
          <View {...ui("at")}>
            {day || time
              ? (around.when ?? asDrawn)(
                  <>
                    {day ? <Text {...ui("day")}>{day}</Text> : null}
                    {time ? <Text {...ui("time")}>{time}</Text> : null}
                  </>,
                )
              : null}
            {typeof place === "string" ? (
              <Text {...ui("place")}>{place}</Text>
            ) : (
              place?.(ui("place"))
            )}
          </View>
        ) : null}
        {count || mark ? (
          <View {...ui("count")}>
            {count === "coming" ? <Hold /> : null}
            {said || mark ? (
              <View {...ui("countLine")}>
                {said ? <Text {...ui("countWords")}>{said.words}</Text> : null}
                {mark ? (
                  <View {...ui("mark")} accessible accessibilityLabel={mark}>
                    <View {...ui("markDot")} />
                    <Text {...ui("markWord")}>{mark}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {said && typeof said.share === "number" ? (
              <View {...ui("track")}>
                <View
                  {...fill}
                  style={[fill.style, { width: wide(said.share) }]}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
        {typeof about === "string" ? (
          <Text {...ui("about")}>{about}</Text>
        ) : (
          about?.(ui("about"))
        )}
        {children}
        {foot || readers ? (
          <View {...ui("foot")}>
            {foot === "coming" ? (
              <Hold lines="two" />
            ) : foot ? (
              <Text {...ui("footWords")}>{foot}</Text>
            ) : null}
            {readers}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Bite({
  side,
  color,
}: {
  side: "left" | "right";
  color: EventTicketProps<At>["color"];
}) {
  return (
    <Svg viewBox={TEAR_ACROSS.box} {...ui("bite")}>
      <Path d={TEAR_ACROSS[side].end} {...ui("tearEnd", { color })} />
      <Path d={TEAR_ACROSS[side].sheet} {...ui("tearSheet")} />
    </Svg>
  );
}

function Hold({ lines }: { lines?: "two" }) {
  return (
    <View {...ui("hold", { lines })}>
      <View {...ui("holdBar")} />
    </View>
  );
}
