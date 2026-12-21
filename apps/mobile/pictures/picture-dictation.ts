/**
 * The composer's mic for the phone picture check (#8446): always drawn. The
 * app draws it only where the phone's speech recogniser says it can run, and
 * a simulator on a CI Mac answers differently from one run to the next, so
 * four pictures used to differ by exactly that button. The walk never taps
 * it. Imported by `entry.ts` after the app's own entry, long before a
 * composer mounts and asks.
 */
import { pinDictationAvailable } from "../lib/dictation/speech";

pinDictationAvailable(true);
