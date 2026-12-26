import { Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { Now } from "../now/now.phone";
import { Take } from "../take/take.phone";
import { Tear } from "../tear/tear.phone";
import { dayTicketLook } from "./day-ticket.look";
import {
  dayTicketPicks,
  openedDayPicks,
  type DayTicketProps,
  type OpenedDayProps,
  type StubDay,
} from "./day-ticket.model";

const ui = phoneLook(dayTicketLook);

/** A meeting as a ticket. What a press does is the caller's, around it. */
export function DayTicket(props: DayTicketProps) {
  const { day, title, line, points = [], take } = props;
  const { color, tall, corner } = dayTicketPicks(props);
  return (
    <View {...ui("frame")}>
      <View {...ui("stub", { color, tall })}>
        <Day {...day} />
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
        {take ? (
          <Take word={take} held={props.held} quiet={props.quiet} />
        ) : null}
        {props.picked ? (
          <View {...ui("picked")}>
            <Glyph name="check" tone="ink" size="small" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A meeting's ticket, opened. What a press on a part does is the caller's. */
export function OpenedDay(props: OpenedDayProps<ReturnType<typeof ui>>) {
  const { day, name, when, place, faces, count, now, labels, about } = props;
  const { menu, children, around = {} } = props;
  const { color, corner } = openedDayPicks(props);
  return (
    <View {...ui("sheet")}>
      <View {...ui("side", { color })}>
        {"mark" in day ? day.mark : <Day {...day} />}
      </View>
      <Tear stub={{ color }} body={color} />
      <View {...ui("main", { color })}>
        <View {...ui("head", { corner })}>
          {typeof name === "string" ? (
            <Text {...ui("name")} accessibilityRole="header">
              {name}
            </Text>
          ) : (
            name(ui("name"))
          )}
          {when
            ? (around.when ?? asDrawn)(<Text {...ui("when")}>{when}</Text>)
            : null}
          {typeof place === "function" ? (
            place(ui("place"))
          ) : place ? (
            <Text {...ui("place")}>{place}</Text>
          ) : null}
        </View>
        {count || now ? (
          <View {...ui("count")}>
            {count === "coming" ? (
              <View {...ui("holdBar")} />
            ) : count ? (
              (around.count ?? asDrawn)(
                <>
                  {faces}
                  <Text {...ui("countWords")}>{count}</Text>
                </>,
              )
            ) : null}
            {now ? <Now word={now} /> : null}
          </View>
        ) : null}
        {labels && labels.length > 0 ? (
          <Labels labels={labels} on="ticket" />
        ) : null}
        {typeof about === "function" ? (
          about(ui("about"))
        ) : about ? (
          <Text {...ui("about")}>{about}</Text>
        ) : null}
        {children}
      </View>
      {menu ? <View {...ui("menu")}>{menu}</View> : null}
    </View>
  );
}

function Day({ month, date }: StubDay) {
  return (
    <>
      <Text {...ui("month")} numberOfLines={1} adjustsFontSizeToFit>
        {month}
      </Text>
      <Text {...ui("date")} numberOfLines={1} adjustsFontSizeToFit>
        {date}
      </Text>
    </>
  );
}
