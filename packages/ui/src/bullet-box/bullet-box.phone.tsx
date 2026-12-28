import { useEffect, useRef } from "react";
import { type TextInput, View } from "react-native";
import { useBulletLines } from "@repo/hooks/use-bullet-lines";
import { MINUTES_PAGE_EDITOR_COPY } from "@repo/validation";
import { AddMore } from "../adding/adding.phone";
import { PaperField } from "../paper-field/paper-field.phone";
import { Point, Points } from "../points/points.phone";
import { pointsLook } from "../points/points.look";
import {
  ADD_LINE_TRACK,
  type BulletBoxProps,
  bulletField,
} from "./bullet-box.model";

/** Points being written. */
export function BulletBox(props: BulletBoxProps) {
  const bullets = useBulletLines(props.value, props.onChange);
  const { lines, landed } = bullets;
  const fields = useRef<(TextInput | null)[]>([]);
  // A phone tells a field's caret as it moves, and never with a press.
  const carets = useRef<{ start: number; end: number }[]>([]);

  useEffect(() => {
    const to = landed();
    if (!to) return;
    const field = fields.current[to.focus];
    field?.focus();
    field?.setSelection?.(to.caret, to.caret);
    carets.current[to.focus] = { start: to.caret, end: to.caret };
  });

  return (
    <View>
      <Points>
        {lines.map((line, index) => (
          <Point
            key={index}
            words={(at) => (
              <PaperField
                {...bulletField(props, index, lines)}
                ref={(input) => {
                  fields.current[index] = input;
                }}
                at={at}
                role={pointsLook.parts.words.base.text!}
                on="page"
                // It breaks only as a block is pasted: Return is a new line's.
                breaks
                submitBehavior="submit"
                onChange={(typed) => {
                  if (typed.includes("\n")) bullets.paste(index, typed);
                  else bullets.type(index, typed);
                }}
                onSubmitEditing={() => {
                  const { start, end } = carets.current[index] ?? {
                    start: line.length,
                    end: line.length,
                  };
                  bullets.split(index, start, end);
                }}
                onSelectionChange={(event) => {
                  carets.current[index] = event.nativeEvent.selection;
                }}
                onKeyPress={(event) => {
                  if (event.nativeEvent.key !== "Backspace") return;
                  if ((carets.current[index]?.end ?? 0) === 0)
                    bullets.joinUp(index);
                }}
              />
            )}
          />
        ))}
      </Points>
      <AddMore
        track={ADD_LINE_TRACK}
        words={MINUTES_PAGE_EDITOR_COPY.addLine}
        onPress={() => {
          const waiting = bullets.add();
          if (waiting !== null) fields.current[waiting]?.focus();
        }}
      />
    </View>
  );
}
