import type { PaperBox } from "@repo/hooks/paper-box";
import { size } from "@repo/theme/phone";
import { Pressable, type PressableProps, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { boxLook } from "./box.look";
import { DRAWN, type BoxProps } from "./box.model";

const ui = phoneLook(boxLook);

/** A box to tick. What a tick does is the caller's, whose press lies over it. */
export function TickBox({ state, size, on }: BoxProps) {
  return (
    <View {...ui("frame", { size })}>
      <Svg viewBox={DRAWN.view} width="100%" height="100%">
        <Path
          d={DRAWN.line}
          fill="none"
          strokeWidth={DRAWN.lineWidth}
          strokeLinecap="round"
          strokeDasharray={state === "free" ? DRAWN.dashes : undefined}
          {...ui("line", { on })}
        />
        {state === "done" ? (
          <Path
            d={DRAWN.tick}
            fill="none"
            strokeWidth={DRAWN.tickWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...ui("tick", { on })}
          />
        ) : null}
      </Svg>
    </View>
  );
}

/**
 * The press over a card's box: all of its cream end, or the corner of an
 * opened one's; or the whole of a step.
 */
export function BoxPress({
  box,
  over = "side",
  onHold,
}: {
  box: PaperBox;
  onHold?: PressableProps["onLongPress"];
  over?: "side" | "corner" | "row";
}) {
  return (
    <Pressable
      {...pressTag(box.track, pressState(!!box.held, false))}
      accessibilityRole="checkbox"
      accessibilityLabel={box.label}
      accessibilityState={{ checked: box.done, disabled: box.held }}
      disabled={box.held}
      onPress={box.onPress}
      onLongPress={onHold}
      style={[styles.box, REACH[over]]}
    />
  );
}

const styles = StyleSheet.create({
  box: { position: "absolute", top: 0, left: 0 },
  boxSide: { width: size.taskStub, bottom: 0 },
  boxCorner: { width: size.taskStub, height: size.taskStub },
  boxRow: { right: 0, bottom: 0 },
});

const REACH = {
  side: styles.boxSide,
  corner: styles.boxCorner,
  row: styles.boxRow,
} as const;
