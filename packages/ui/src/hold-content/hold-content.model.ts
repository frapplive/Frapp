/**
 * What the page still waits on: one hold for each loading shape on the screen
 * (#7604). The app's own timer of a page's content (`ui/content-ready.ts`)
 * hands over its gate once, and is told of each.
 */
type Hold = () => () => void;

let gate: Hold | null = null;
const holds = new Set<{ release?: () => void }>();

/** The app's gate. What already loads is held in it from here on. */
export function setContentGate(next: Hold): void {
  gate = next;
  for (const hold of holds) hold.release = next();
}

/** Holds the page's content back until what it returns is called. */
export function holdContent(): () => void {
  const hold: { release?: () => void } = { release: gate?.() };
  holds.add(hold);
  return () => {
    holds.delete(hold);
    hold.release?.();
  };
}

/** Whether any part of what is on screen is still loading. */
export const contentIsLoading = (): boolean => holds.size > 0;

let press: (() => void) | null = null;

/** The app's timer of a page's content, for a press no touch or click tells it of. */
export function setKeyPress(next: () => void): void {
  press = next;
}

/** A key opened something: the keyboard's own button, or a code's last digit. */
export const pressedByKey = (): void => press?.();
