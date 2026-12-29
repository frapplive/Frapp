import { space } from "@repo/theme/phone";
import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { wide } from "../look/share";
import { seasonCardLook } from "./season-card.look";
import {
  BLANK,
  SEASON_COMING,
  seasonCardDrawn,
  type SeasonCardProps,
  type SeasonDrawn,
} from "./season-card.model";

const ui = phoneLook(seasonCardLook);

/** A season's numbers and where today is in it, its name on top. */
export const SeasonCard = (props: SeasonCardProps) => (
  <Card {...seasonCardDrawn(props)} />
);

/** The card while its season loads, for inside a `Skeleton`. */
export const SeasonCardComing = () => <Card {...SEASON_COMING} />;

function Card({ term, stats, line, opened, standing }: SeasonDrawn) {
  const [gone, bids, today] = [ui("gone"), ui("bids"), ui("today")];
  return (
    <View {...ui("frame")}>
      <View {...ui("cut")}>
        <View {...ui("end")}>
          <Text {...ui("term")} accessibilityRole="header">
            {term}
          </Text>
        </View>
        <View {...ui("rest")}>
          <View {...ui("stats")}>
            {stats.map((stat) => (
              <View
                key={stat.key}
                {...ui("stat")}
                accessible
                accessibilityLabel={`${stat.value} ${stat.label}`}
              >
                <Text {...ui("number")}>
                  {stat.value?.toLocaleString() ?? BLANK}
                </Text>
                <Text {...ui("says")}>{stat.label}</Text>
              </View>
            ))}
          </View>
          <View {...ui("timeline")}>
            {line ? (
              <View
                {...ui("line")}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View {...ui("rail")}>
                  {line.gone === null ? null : (
                    <View
                      {...gone}
                      style={[gone.style, { width: wide(line.gone) }]}
                    />
                  )}
                </View>
                {line.bids ? (
                  <View
                    {...bids}
                    style={[
                      bids.style,
                      {
                        left: wide(line.bids.start),
                        width: wide(line.bids.width),
                      },
                    ]}
                  />
                ) : null}
                {line.gone === null ? null : (
                  <View
                    {...today}
                    style={[
                      today.style,
                      styles.today,
                      { left: wide(line.gone) },
                    ]}
                  />
                )}
              </View>
            ) : null}
            <View {...ui("days")}>
              {opened ? <Text {...ui("day")}>{opened}</Text> : null}
              <Text {...ui(opened ? "until" : "day")}>{standing}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Its middle, not its edge, stands on today.
  today: { marginLeft: -space[2] },
});
