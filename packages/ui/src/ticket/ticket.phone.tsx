import { Text, useWindowDimensions, View } from "react-native";
import { size as sizes } from "@repo/theme/phone";
import { container } from "@repo/theme/tokens";
import { Details } from "../detail/detail.phone";
import { Picture } from "../drawing/drawing.phone";
import { Label } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { Tear } from "../tear/tear.phone";
import { ticketLook } from "./ticket.look";
import { ticketPicks, type TicketProps } from "./ticket.model";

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
  // The one coming up is every other ticket's size there.
  const fitSize = next && narrow ? undefined : size;
  return (
    <View {...ui("frame", { size })}>
      <View {...ui("stub", { ...stub, size: fitSize })}>
        {hour ? (
          // A stub is one width, so an hour set very large is fitted to it.
          <Text
            {...ui("hour", { size: fitSize, state })}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {hour}
          </Text>
        ) : null}
        {under ? <Text {...ui("under", { size, state })}>{under}</Text> : null}
      </View>
      <Tear stub={stub} body={cut} size={size} />
      <View {...ui("body", { cut, size, name })}>
        {drawn ? (
          <View {...ui("picture", { size, state })}>
            <Picture name={drawn} {...ui("art")} />
          </View>
        ) : null}
        <Text {...ui("title", { size: fitSize, fit })} numberOfLines={2}>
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
            <Label {...label} />
          </View>
        ) : null}
        {details?.length ? <Details details={details} on="ticket" /> : null}
      </View>
    </View>
  );
}
