import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { Take } from "../take/take.phone";
import { Tear } from "../tear/tear.phone";
import { dayTicketLook } from "./day-ticket.look";
import { dayTicketPicks, type DayTicketProps } from "./day-ticket.model";

const ui = phoneLook(dayTicketLook);

/** A meeting as a ticket. What a press does is the caller's, around it. */
export function DayTicket(props: DayTicketProps) {
  const { day, title, line, points = [], take } = props;
  const { color, tall, corner } = dayTicketPicks(props);
  return (
    <View {...ui("frame")}>
      <View {...ui("stub", { color, tall })}>
        <Text {...ui("month")} numberOfLines={1} adjustsFontSizeToFit>
          {day.month}
        </Text>
        <Text {...ui("date")} numberOfLines={1} adjustsFontSizeToFit>
          {day.date}
        </Text>
      </View>
      <Tear stub={{ color }} body={color} />
      <View {...ui("body", { color })}>
        <View {...ui("words")}>
          <Text {...ui("title", { corner })} numberOfLines={2}>
            {title}
          </Text>
          {line ? <Text {...ui("line")}>{line}</Text> : null}
          {points.length > 0 ? (
            <View {...ui("points")}>
              {points.map((point) => (
                <View key={point} {...ui("point")}>
                  <View {...ui("mark")}>
                    <View {...ui("dot")} />
                  </View>
                  <Text {...ui("said")} numberOfLines={3}>
                    {point}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {take ? <Take word={take} held={props.held} /> : null}
      </View>
    </View>
  );
}
