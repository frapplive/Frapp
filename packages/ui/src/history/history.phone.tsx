import { Fragment } from "react";
import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { historyLook } from "./history.look";
import { placeOf, type HistoryProps } from "./history.model";

const ui = phoneLook(historyLook);

/** What has happened, newest first. */
export function History({ items }: HistoryProps) {
  return (
    <View {...ui("frame")} accessibilityRole="list">
      {items.map(({ id, symbol, title, line, end, around = asDrawn }, at) => (
        <Fragment key={id}>
          {around(
            <View {...ui("item")}>
              <View {...ui("side")}>
                <View {...ui("symbol")}>{symbol}</View>
                {at < items.length - 1 ? <View {...ui("thread")} /> : null}
              </View>
              <View {...ui("words", { at: placeOf(at, items) })}>
                <Text {...ui("title")}>{title}</Text>
                {line ? <Text {...ui("line")}>{line}</Text> : null}
              </View>
              {end ? <View {...ui("end")}>{end}</View> : null}
            </View>,
          )}
        </Fragment>
      ))}
    </View>
  );
}
