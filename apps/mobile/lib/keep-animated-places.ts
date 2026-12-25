import { animatedValueHandover } from "./animated-value-handover";

/**
 * Keeps a view where an animation left it, however busy the phone is (#9029).
 *
 * Reanimated holds what it has moved in a native list, and puts it back each
 * time React redraws the view. The version in the store builds (4.5.1) drops a
 * value from that list once it has been still for two seconds, and a timer in
 * JavaScript has the second before that to hand the value to React. When
 * JavaScript stalls for longer, the timer misses it: the value is gone, and the
 * next redraw puts the view back where it started. What had risen with the
 * keyboard went behind it at the next letter typed.
 *
 * Asking for what to hand over is also what drops it, so the timer is never
 * started. The list then keeps each view until it unmounts, as it did before
 * Reanimated 4.3.
 *
 * 4.5.5 drops a value only once React has it, but in native code, which comes
 * with a store build. This goes then: its spec fails to say so.
 */
export function keepAnimatedPlaces(
  handover: { registerInterval: () => void } | null,
) {
  if (handover) handover.registerInterval = () => undefined;
}

keepAnimatedPlaces(animatedValueHandover());
