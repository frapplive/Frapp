"use client";

import { useLayoutEffect, useRef } from "react";
import { useBulletLines } from "@repo/hooks/use-bullet-lines";
import { MINUTES_PAGE_EDITOR_COPY } from "@repo/validation";
import { AddMore } from "../adding/adding.web";
import { PaperField } from "../paper-field/paper-field.web";
import { Point, Points } from "../points/points.web";
import {
  ADD_LINE_TRACK,
  type BulletBoxProps,
  bulletField,
} from "./bullet-box.model";

/** Points being written. */
export function BulletBox(props: BulletBoxProps) {
  const bullets = useBulletLines(props.value, props.onChange);
  const { lines, landed } = bullets;
  const fields = useRef<(HTMLTextAreaElement | null)[]>([]);

  useLayoutEffect(() => {
    const to = landed();
    const field = to && fields.current[to.focus];
    if (!field) return;
    field.focus();
    field.setSelectionRange(to.caret, to.caret);
  });

  return (
    <div className="fr:flex fr:flex-col">
      <Points>
        {lines.map((line, index) => (
          <Point
            key={index}
            words={(atClass) => (
              <PaperField
                {...bulletField(props, index, lines)}
                ref={(node) => {
                  fields.current[index] = node;
                }}
                at={atClass}
                on="page"
                onChange={(typed) => bullets.type(index, typed)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  const { selectionStart: start, selectionEnd: end } =
                    event.currentTarget;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    bullets.split(index, start, end);
                  } else if (
                    event.key === "Backspace" &&
                    end === 0 &&
                    bullets.joinUp(index)
                  ) {
                    event.preventDefault();
                  }
                }}
                onPaste={(event) => {
                  const block = event.clipboardData.getData("text");
                  if (!block.includes("\n")) return;
                  event.preventDefault();
                  const { selectionStart, selectionEnd } = event.currentTarget;
                  bullets.paste(index, block, {
                    before: line.slice(0, selectionStart),
                    after: line.slice(selectionEnd),
                  });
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
    </div>
  );
}
