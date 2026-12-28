import { Children, Fragment, type ReactNode } from "react";
import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { OnPlateProvider } from "../stands-on/stands-on.phone";
import { plateLook } from "./plate.look";
import {
  plateCut,
  rowPicks,
  type PlateTileProps,
  type PlateProps,
  type PlateRowProps,
  type SmallPlateProps,
} from "./plate.model";

const ui = phoneLook(plateLook);
type At = ReturnType<typeof ui>;

/** A part in a color no token names. */
const inColour = (part: At, color: string, light?: string) => ({
  ...part,
  style: [
    part.style,
    { backgroundColor: color, experimental_backgroundImage: light },
  ],
});

/**
 * Something officers set up, in its own color, and what is set about it. The
 * controls on it are told what they stand on: its colored end, or the rest.
 */
export function Plate({
  color,
  over,
  name,
  writing,
  lead,
  end,
  children,
}: PlateProps<At>) {
  const { stub, side, near, light, picks } = plateCut(color, writing);
  const onEnd = (it: ReactNode) =>
    it && <OnPlateProvider value={side}>{it}</OnPlateProvider>;
  const rows = Children.toArray(children);
  return (
    <View {...ui("frame")}>
      <View {...inColour(ui("end"), stub)}>
        {onEnd(lead)}
        <View {...ui("named")}>
          {over ? <Text {...ui("over", picks)}>{over}</Text> : null}
          <View {...ui("nameBox", picks)}>
            {typeof name === "string" ? (
              <Text {...ui("name", picks)} accessibilityRole="header">
                {name}
              </Text>
            ) : (
              onEnd(name(ui("name", picks)))
            )}
          </View>
        </View>
        {onEnd(end)}
      </View>
      <View {...inColour(ui("rest"), near, light)}>
        <OnPlateProvider value="rest">
          {rows.map((row, at) => (
            <Fragment key={at}>
              {at > 0 ? <View {...ui("rule")} /> : null}
              {row}
            </Fragment>
          ))}
        </OnPlateProvider>
      </View>
    </View>
  );
}

/** One thing set about it. */
export function PlateRow({
  label,
  note,
  value,
  children,
  around = asDrawn,
}: PlateRowProps<At>) {
  const picks = rowPicks(value);
  return around(
    <View {...ui("row")}>
      <View {...ui("says", picks)} style={[ui("says", picks).style, SHRINKS]}>
        <Text {...ui("label")}>{label}</Text>
        {note ? <Text {...ui("note")}>{note}</Text> : null}
      </View>
      <View {...ui("side", picks)}>
        {typeof value === "string" ? (
          <Text {...ui("value")} style={[ui("value").style, SHRINKS]}>
            {value}
          </Text>
        ) : (
          value?.(ui("value"))
        )}
        {children}
      </View>
    </View>,
  );
}

/** Something set into it, cut short where it is long: what copies it copies it all. */
export function PlateTile({
  words,
  lead,
  line,
  end,
  around = asDrawn,
}: PlateTileProps) {
  return (
    <View {...ui("held")}>
      {around(
        <View {...ui("tile")}>
          {lead}
          <Text
            {...ui("tileWords")}
            style={[ui("tileWords").style, FILLS]}
            numberOfLines={1}
          >
            {words}
          </Text>
          {end}
        </View>,
      )}
      {line ? <Text {...ui("until")}>{line}</Text> : null}
    </View>
  );
}

/** Picks that say what they are themselves: a day, how long. They wrap. */
export function PlatePicks({ children }: { children: ReactNode }) {
  return <View {...ui("picks")}>{children}</View>;
}

/** The plate as one line of a list. What a press does is the caller's. */
export function SmallPlate({ color, lead, name, line, end }: SmallPlateProps) {
  const { stub, near, light } = plateCut(color);
  return (
    <View {...ui("small")}>
      <View {...inColour(ui("smallEnd"), stub)}>{lead}</View>
      <View {...inColour(ui("smallRest"), near, light)}>
        <View {...ui("smallWords")}>
          <Text {...ui("smallName")}>{name}</Text>
          {line ? <Text {...ui("smallLine")}>{line}</Text> : null}
        </View>
        {end}
      </View>
    </View>
  );
}

/** Long words wrap beside what is after them, where a view's never shrink. */
const SHRINKS = { flexShrink: 1 } as const;
const FILLS = { flex: 1 } as const;
