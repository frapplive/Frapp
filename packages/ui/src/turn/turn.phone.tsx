import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { turnLook } from "./turn.look";
import {
  FOLDED_LINES,
  type QuestionProps,
  type ReadStepProps,
  type SourceProps,
} from "./turn.model";

const ui = phoneLook(turnLook);

/** What was asked. */
export function Question({ children, folded, more }: QuestionProps) {
  return (
    <View {...ui("asked")}>
      <View {...ui("bubble")}>
        <Text
          {...ui("question")}
          accessibilityRole="header"
          numberOfLines={folded ? FOLDED_LINES : undefined}
        >
          {children}
        </Text>
      </View>
      {more}
    </View>
  );
}

/** One kind of thing Frapp read. */
export function ReadStep({ icon, words, failed, last }: ReadStepProps) {
  return (
    <View {...ui("step", { step: last ? "last" : undefined })}>
      <View {...ui("rail")}>
        {icon}
        {last ? null : <View {...ui("line")} />}
      </View>
      <Text {...ui("stepWords", { read: failed ? "failed" : undefined })}>
        {words}
      </Text>
    </View>
  );
}

/** One place an answer came from. What a press does is the caller's. */
export function Source({ icon, name, kind, day }: SourceProps) {
  return (
    <View {...ui("source")}>
      {icon}
      <View {...ui("sourceWords")}>
        <Text {...ui("sourceName")} numberOfLines={2}>
          {name}
        </Text>
        {kind ? (
          <Text {...ui("sourceKind")} numberOfLines={1}>
            {kind}
          </Text>
        ) : null}
      </View>
      {day ? <Text {...ui("sourceDay")}>{day}</Text> : null}
    </View>
  );
}

/** Frapp's gold round what it offers to make, until someone says yes. */
export function Offer({ children }: { children: ReactNode }) {
  return <View {...ui("offer")}>{children}</View>;
}

/** That it was made, under it. */
export function Done({
  icon,
  children,
}: {
  icon: ReactNode;
  children: string;
}) {
  return (
    <View {...ui("done")}>
      {icon}
      <Text {...ui("doneWords")} accessibilityLiveRegion="polite">
        {children}
      </Text>
    </View>
  );
}
