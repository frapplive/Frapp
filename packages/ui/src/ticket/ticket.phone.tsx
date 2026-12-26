import { Text, useWindowDimensions, View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { size as sizes } from "@repo/theme/phone";
import { container } from "@repo/theme/tokens";
import { Details } from "../detail/detail.phone";
import { Picture } from "../drawing/drawing.phone";
import { Label } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { ticketLook } from "./ticket.look";
import { TEAR, ticketPicks, type TicketProps } from "./ticket.model";

const ui = phoneLook(ticketLook);

/** An event as a ticket. What a press does is the caller's, around it. */
export function Ticket(props: TicketProps) {
  const { title, day, place, until, picture, next, label, details } = props;
  const { hour, under, stub, cut, size, state, name } = ticketPicks(props);
  // A screen's width less its gutters, which is a ticket's on every page.
  const across = useWindowDimensions().width - 2 * sizes.screenInset;
  const narrow = across < container.ticketNarrow;
  const drawn = size === "small" || narrow ? undefined : picture;
  const fit = drawn ? undefined : "narrow";
  return (
    <View {...ui("frame", { size })}>
      <View {...ui("stub", { ...stub, size })}>
        {hour ? (
          // A stub is one width, so an hour set very large is fitted to it.
          <Text
            {...ui("hour", { size, state })}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {hour}
          </Text>
        ) : null}
        {under ? <Text {...ui("under", { size, state })}>{under}</Text> : null}
      </View>
      <View {...ui("tear", { size })}>
        <Svg viewBox={TEAR.box} {...ui("bite", { size })}>
          <Path d={TEAR.stub} {...ui("tearStub", stub)} />
          <Path d={TEAR.body} {...ui("tearBody", { cut })} />
        </Svg>
        <View {...ui("seam")}>
          <Svg {...ui("line")}>
            <Rect width="50%" height="100%" {...ui("tearStub", stub)} />
            <Rect
              x="50%"
              width="50%"
              height="100%"
              {...ui("tearBody", { cut })}
            />
            <Line
              x1="50%"
              x2="50%"
              y2="100%"
              strokeWidth={2}
              strokeDasharray={TEAR.holes}
              {...ui("holes")}
            />
          </Svg>
        </View>
        <Svg viewBox={TEAR.box} {...ui("bite", { size })}>
          <Path d={TEAR.stubBottom} {...ui("tearStub", stub)} />
          <Path d={TEAR.bodyBottom} {...ui("tearBody", { cut })} />
        </Svg>
      </View>
      <View {...ui("body", { cut, size, name })}>
        {drawn ? (
          <View {...ui("picture", { size, state })}>
            <Picture name={drawn} {...ui("art")} />
          </View>
        ) : null}
        <Text {...ui("title", { size, fit })} numberOfLines={2}>
          {title}
        </Text>
        {day ? <Text {...ui("place", { size, fit })}>{day}</Text> : null}
        {place ? (
          <Text {...ui("place", { size, fit })} numberOfLines={next ? 3 : 2}>
            {place}
          </Text>
        ) : null}
        {next && until ? <Text {...ui("until", { fit })}>{until}</Text> : null}
        {label ? (
          <View {...ui("label")}>
            <Label {...label} on={next ? undefined : "ticket"} />
          </View>
        ) : null}
        {details?.length ? <Details details={details} /> : null}
      </View>
    </View>
  );
}
