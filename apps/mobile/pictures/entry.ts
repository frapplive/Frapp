/**
 * The app's entry for the phone picture check (#8381), and only for it: the
 * check bundles with `--entry-file pictures/entry.ts`; every other build
 * starts at `expo-router/entry`, as package.json says. The clock and the
 * hidden text cursor go first.
 */
import "./picture-clock";
import "./picture-caret";
import "expo-router/entry";
