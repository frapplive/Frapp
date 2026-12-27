import { look } from "../look/look";
import { plateInk } from "../stands-on/plate-ink";

/**
 * On wears the chapter's color, because a switch that is on is a thing that is
 * on; off is a quiet track. On a plate's bright end the chapter's color would
 * be lost on itself, so on is the plate's ink.
 */
export const switchLook = look({
  name: "switch",
  variants: {
    ink: ["on", "onNight", "onDay", "offRest", "offNight", "offDay"],
  },
  parts: {
    track: {
      base: {
        width: "control",
        height: "icon",
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 0.5,
        paddingRight: 0.5,
        borderRadius: "full",
        backgroundColor: "fillActive",
      },
      when: {
        ink: {
          on: { backgroundColor: "accent.primary" },
          onNight: { backgroundColor: plateInk("night", "words") },
          onDay: { backgroundColor: plateInk("day", "words") },
          offRest: { backgroundColor: plateInk("rest", "under") },
          offNight: { backgroundColor: plateInk("night", "under") },
          offDay: { backgroundColor: plateInk("day", "under") },
        },
      },
    },
    knob: {
      base: {
        width: "iconSmall",
        height: "iconSmall",
        borderRadius: "full",
        backgroundColor: "textMuted",
      },
      when: {
        ink: {
          on: { backgroundColor: "accent.onPrimary" },
          // On a track of ink, in the other end's.
          onNight: { backgroundColor: plateInk("day", "words") },
          onDay: { backgroundColor: plateInk("night", "words") },
          offRest: { backgroundColor: plateInk("rest", "quiet") },
          offNight: { backgroundColor: plateInk("night", "quiet") },
          offDay: { backgroundColor: plateInk("day", "quiet") },
        },
      },
    },
  },
});
export type SwitchLook = typeof switchLook;
