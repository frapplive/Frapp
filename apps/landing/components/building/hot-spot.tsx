import { RotateCcw } from "lucide-react";
import styles from "./hot-spot.module.css";

/** Something on a screen that can be pressed, in that screen's own points. */
export type Spot = readonly [
  left: number,
  top: number,
  width: number,
  height: number,
];
export type Size = readonly [width: number, height: number];

/** Where a spot goes on a picture `on` big, whatever size the picture is shown at. */
export function placedOn(
  [across, down]: Size,
  [left, top, width, height]: Spot,
): React.CSSProperties {
  const share = (points: number, of: number) => `${(points / of) * 100}%`;
  return {
    left: share(left, across),
    top: share(top, down),
    width: share(width, across),
    height: share(height, down),
  };
}

/**
 * A button in a picture of the app. What it looks like is in the picture, so
 * this is only where to press: `at` is its place on something `on` big, both in
 * the app's own points. Once the scene is at its end it has no `label`, and the
 * same button is a round arrow back to the start.
 */
export function HotSpot({
  at,
  on,
  label,
  next = false,
  row = false,
  goingIn = false,
  ...button
}: {
  at: Spot;
  on: Size;
  label: string | undefined;
  /** It's what to press next, and has a gold ring. */
  next?: boolean;
  /** It's a row in a list, not a round button. */
  row?: boolean;
  /** It's being pressed. */
  goingIn?: boolean;
} & Omit<React.ComponentProps<"button">, "type" | "style">) {
  const again = label === undefined;
  return (
    <button
      {...button}
      type="button"
      className={`${styles.spot} ${again ? styles.again : ""} ${button.className ?? ""}`}
      style={placedOn(on, at)}
      aria-label={label ?? "Start over"}
      data-next={(next && !again) || undefined}
      data-row={row || undefined}
      data-going-in={goingIn || undefined}
    >
      {again ? <RotateCcw /> : null}
    </button>
  );
}
