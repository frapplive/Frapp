// First, so Reanimated starts up in its own order.
import "react-native-reanimated";

/**
 * The timer in Reanimated that hands values to React (`keep-animated-places.ts`).
 * It isn't exported, so it is taken by its path. Required, not imported: an
 * import would bring Reanimated's own source into this app's type check.
 */
export function animatedValueHandover(): { registerInterval: () => void } {
  const { PropsRegistryGarbageCollector } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react-native-reanimated/src/PropsRegistryGarbageCollector") as {
      PropsRegistryGarbageCollector: { registerInterval: () => void };
    };
  return PropsRegistryGarbageCollector;
}
