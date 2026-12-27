import { Text, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { wide } from "../look/share";
import { Rating } from "../rating/rating.phone";
import { ballotLook } from "./ballot.look";
import {
  markOf,
  splitParts,
  stepShares,
  type BallotProps,
  type BallotStepsProps,
} from "./ballot.model";

const ui = phoneLook(ballotLook);

/** Somebody the chapter is voting on. The answers are the caller's, under it. */
export function Ballot({
  name,
  color,
  rating,
  by,
  notes,
  facts,
  turnout,
  outcome,
  split,
  foot,
  large,
}: BallotProps) {
  const mark = markOf(outcome?.went);
  const size = large ? "large" : undefined;
  return (
    <View {...ui("frame")}>
      <View {...ui("top", { color })}>
        <Text {...ui("name", { size })} accessibilityRole="header">
          {name}
        </Text>
        {rating ? <Rating {...rating} on="stub" /> : null}
      </View>
      <View {...ui("body", { color })}>
        {by ? <Text {...ui("by")}>{by}</Text> : null}
        {notes}
        {facts?.length ? (
          <View {...ui("facts")}>
            {facts.map(({ key, symbol, words }) => (
              <View key={key} {...ui("fact")}>
                <View {...ui("mark")}>{symbol}</View>
                <Text {...ui("words")}>{words}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {outcome ? (
          <View {...ui("outcome")}>
            {mark ? (
              <View {...ui("disc")}>
                <Glyph {...mark} />
              </View>
            ) : null}
            <Text {...ui("word", { size })}>{outcome.word}</Text>
          </View>
        ) : null}
        {foot}
        {split ? (
          <View {...ui("split")}>
            <View {...ui("shares")}>
              {splitParts(split).map(([answer, count]) => {
                const share = ui("share", { answer });
                return (
                  <View
                    key={answer}
                    {...share}
                    style={[share.style, { flexGrow: count }]}
                  />
                );
              })}
            </View>
            <Counts size={size} line={split.line} beside={split.toPass} />
          </View>
        ) : null}
        {turnout ? <Turnout {...turnout} color={color} size={size} /> : null}
      </View>
    </View>
  );
}

function Turnout({
  fill,
  mark,
  line,
  needed,
  short,
  color,
  size,
}: NonNullable<BallotProps["turnout"]> & Pick<BallotProps, "color"> & Size) {
  const filled = ui("fill", { color, tone: short ? "short" : undefined });
  const least = ui("least");
  return (
    <View {...ui("turnout")}>
      <View {...ui("bar")}>
        <View {...filled} style={[filled.style, { width: wide(fill) }]} />
        <View {...least} style={[least.style, { left: wide(mark) }]} />
      </View>
      <Counts size={size} line={line} beside={needed} />
    </View>
  );
}

type Size = { size: "large" | undefined };

/** The bar over it, in words, and what it takes. */
function Counts({
  size,
  line,
  beside,
}: Size & { line: string; beside?: string | null }) {
  return (
    <View {...ui("counts")}>
      <Text {...ui("voted", { size })}>{line}</Text>
      {beside ? <Text {...ui("needed", { size })}>{beside}</Text> : null}
    </View>
  );
}

/** How many of the people in the vote have come up, the one shown included. */
export function BallotSteps(props: BallotStepsProps) {
  const come = ui("come");
  return (
    <View {...ui("steps")}>
      {stepShares(props).map((share, step) => (
        <View key={step} {...ui("step")}>
          {share > 0 ? (
            <View {...come} style={[come.style, { width: wide(share) }]} />
          ) : null}
        </View>
      ))}
    </View>
  );
}
