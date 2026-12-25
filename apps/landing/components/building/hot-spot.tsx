import { RotateCcw } from "lucide-react";
import stepped from "./stepped-screen.module.css";
import { placedOn, type Spot } from "./stepped-screen";
import styles from "./hot-spot.module.css";

/** What a button is while it's the one to press again from the start. */
const START_OVER = "Start over";

/**
 * A button in a picture of the app. What it looks like is in the picture, so
 * this is only where to press: `at` is its place on something `on` big, both in
 * the app's own points. Once the scene is at its end the same button is a round
 * arrow (`again`).
 */
export function HotSpot({
  at,
  on,
  label,
  again = false,
  next = false,
  goingIn = false,
  ...button
}: {
  at: Spot;
  on: readonly [width: number, height: number];
  label: string;
  again?: boolean;
  /** It's what to press next, and has a gold ring. */
  next?: boolean;
  /** It's being pressed. */
  goingIn?: boolean;
} & Omit<React.ComponentProps<"button">, "type" | "style">) {
  const look = again ? `${stepped.again} ${styles.again}` : styles.spot;
  return (
    <button
      {...button}
      type="button"
      className={`${look} ${button.className ?? ""}`}
      style={placedOn(on, at)}
      aria-label={again ? START_OVER : label}
      data-next={(next && !again) || undefined}
      data-going-in={goingIn || undefined}
    >
      {again ? <RotateCcw /> : null}
    </button>
  );
}
