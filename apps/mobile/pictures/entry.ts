/**
 * The app's entry for the phone picture check (#8381), and only for it: the
 * check bundles with `--entry-file pictures/entry.ts`; every other build
 * starts at `expo-router/entry`, as package.json says. The clock goes first;
 * the mic's pin (#8446) and the photo library's go last, once the app's own
 * entry has set up.
 */
import "./picture-clock";
import "expo-router/entry";
import "./picture-dictation";
import "./picture-photos";
