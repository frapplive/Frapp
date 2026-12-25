import { expect } from "vitest";
import type { ReactTestInstance } from "react-test-renderer";
import { flatStyle } from "./flat-style";

/**
 * Asserts a pressable row is drawn through `PressableRow`
 * (`components/list-section.tsx`): its `Pressable` sits directly inside a
 * `View` that carries the row's corner radius and `overflow: "hidden"`. That
 * parent is what rounds the Android ripple; why the row cannot round it itself
 * is `usePressFeedback`'s JSDoc.
 *
 * Returns the clip's style and the row's resting style, so a spec can pin
 * where the row's margins ended up: on the clip, so the row sits where it did.
 */
export function expectRoundedRipple(
  pressable: ReactTestInstance,
  radius: number,
): { clip: Record<string, unknown>; resting: Record<string, unknown> } {
  expect(pressable.props.android_ripple?.color).toMatch(/^rgba\(/);
  const parent = pressable.parent;
  expect(parent?.type as unknown).toBe("View");
  const clip = flatStyle(parent!.props.style);
  expect(clip.overflow).toBe("hidden");
  expect(clip.borderRadius).toBe(radius);
  const resting = flatStyle(pressable.props.style({ pressed: false }));
  // The row keeps its own radius too, for its border and the iOS lift.
  expect(resting.borderRadius).toBe(radius);
  return { clip, resting };
}
