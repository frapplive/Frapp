import { size, space } from "@repo/theme/phone";
import { moreLabel } from "@repo/validation";
import { type ReactNode, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardPress } from "../card-press/card-press.phone";
import { emojiText } from "../emoji/emoji.phone";
import { Glyph } from "../glyph/glyph.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { type MenuEntry, MoreMenu, useThingMenu } from "../menu/menu.phone";
import { Now } from "../now/now.phone";
import { type CardTake, Take, TakePress } from "../take/take.phone";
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
        {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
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

/**
 * A meeting's ticket under a finger: a press opens it, a hold is its menu, and its button is a press of its own beside the
 * ticket's. One of a few to pick from (`picked`) is a radio, ringed while it
 * is the one.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu,
  picked,
  onOpen,
  ...drawn
}: {
  track: string;
  title: string;
  /** What its ⋯ is said to be for: a name alone is every week's meeting. */
  named: string;
  /** All it says, in one line. */
  label: string;
  take?: CardTake | null;
  /** Its hold's rows, and its ⋯. */
  menu?: readonly MenuEntry[];
  picked?: boolean;
  /** Left out where there is nothing to open: it is only read. */
  onOpen?: () => void;
} & Pick<DayTicketProps, "day" | "line" | "points" | "color" | "quiet">) {
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  return (
    <View ref={box} collapsable={false}>
      <CardPress
        track={track}
        label={label}
        ring={picked ? "picked" : undefined}
        held={thing.isOpen}
        accessibilityRole={
          picked !== undefined ? "radio" : onOpen ? "button" : undefined
        }
        accessibilityState={
          picked !== undefined ? { checked: picked } : undefined
        }
        {...thing.actions}
        disabled={!onOpen}
        onPress={onOpen}
        onLongPress={thing.onLongPress}
      >
        <DayTicket
          {...drawn}
          title={emojiText(title, "title")}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
          picked={picked}
          corner={thing.has ? "menu" : undefined}
        />
      </CardPress>
      {take ? <TakePress take={take} onHold={thing.onLongPress} /> : null}
      {menu && thing.has ? (
        <View style={styles.more} pointerEvents="box-none">
          <MoreMenu
            track={`${track}: more`}
            label={moreLabel(named)}
            entries={menu}
          />
        </View>
      ) : null}
      {thing.node}
    </View>
  );
}

/** Tickets, one under another. */
export function MeetingStack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

const styles = StyleSheet.create({
  more: { position: "absolute", top: 0, right: space[0.5] },
  stack: { gap: space[2.5], paddingHorizontal: size.screenInset },
});
