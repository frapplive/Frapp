import { drawArt } from "@repo/theme/drawing";
import { PICTURE_SIZE, PICTURES } from "@repo/theme/pictures";
import { useId, useMemo } from "react";
import { Text, View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { Drawing } from "../drawing/drawing.phone";
import { phoneLook } from "../look/phone";
import { ticketLook } from "./ticket.look";
import { TEAR, ticketPicks, type TicketProps } from "./ticket.model";

const ui = phoneLook(ticketLook);

/** An event as a ticket. What a press does is the caller's, around it. */
export function Ticket(props: TicketProps) {
  const { title, place, until, picture, next, stamp } = props;
  const { hour, under, stub, cut, size, state, name, ink } = ticketPicks(props);
  const id = useId();
  const art = useMemo(
    () => drawArt(PICTURES[picture], id, false),
    [picture, id],
  );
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
        <View {...ui("picture", { size, state })}>
          <Svg
            viewBox={`0 0 ${PICTURE_SIZE} ${PICTURE_SIZE}`}
            fill="none"
            {...ui("art")}
          >
            <Drawing art={art} />
          </Svg>
        </View>
        <Text {...ui("title", { size })} numberOfLines={2}>
          {title}
        </Text>
        {place ? (
          <Text {...ui("place", { size })} numberOfLines={next ? 3 : 2}>
            {place}
          </Text>
        ) : null}
        {next && until ? <Text {...ui("until")}>{until}</Text> : null}
        {stamp ? (
          <View {...ui("stamp", { ink })}>
            <Text {...ui("stampWord", { ink })}>{stamp.word}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
