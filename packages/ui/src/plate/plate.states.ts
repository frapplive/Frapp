import type { plateLook } from "./plate.look";
import type {
  PlateTileProps,
  PlateProps,
  PlateRowProps,
  SmallPlateProps,
} from "./plate.model";

type Part = keyof typeof plateLook.parts;

/**
 * Every state a plate can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const plateStates: Record<
  string,
  {
    props: PlateProps<never> & { name: string };
    rows: (PlateRowProps<never> & { value?: string })[];
    draws: Part[];
  }
> = {
  "a chapter's, with its name to write on": {
    props: {
      color: "#efb63b",
      lead: "BT",
      name: "Beta Theta Omega",
      writing: true,
    },
    rows: [
      { label: "University", value: "Westfield University" },
      { label: "Color", children: "Gold" },
    ],
    draws: [
      "frame",
      "end",
      "named",
      "nameBox",
      "name",
      "rest",
      "row",
      "says",
      "label",
      "side",
      "value",
      "rule",
      "row",
      "says",
      "label",
      "side",
    ],
  },
  "one that is on, with its switch": {
    props: { color: "#1b2a5c", name: "Join link", end: "On" },
    rows: [{ label: "They join as", value: "New Member" }],
    draws: [
      "frame",
      "end",
      "named",
      "nameBox",
      "name",
      "rest",
      "row",
      "says",
      "label",
      "side",
      "value",
    ],
  },
  "one whose name says what it is first": {
    props: { color: "#cfc5b6", over: "Semester ending", name: "Fall 2026" },
    rows: [
      {
        label: "Role for new invites",
        note: "That role is gone. Pick another.",
        children: "Pick a role",
      },
    ],
    draws: [
      "frame",
      "end",
      "named",
      "over",
      "nameBox",
      "name",
      "rest",
      "row",
      "says",
      "label",
      "note",
      "side",
    ],
  },
};

export const smallPlateStates: Record<
  string,
  { props: SmallPlateProps; draws: Part[] }
> = {
  "a chapter and where it is": {
    props: {
      color: "#efb63b",
      lead: "BT",
      name: "Beta Theta Omega",
      line: "Westfield University",
      end: "Open",
    },
    draws: [
      "small",
      "smallEnd",
      "smallRest",
      "smallWords",
      "smallName",
      "smallLine",
    ],
  },
  "a chapter with no school yet": {
    props: { color: "#8b1e2d", lead: "KD", name: "Kappa Delta Rho" },
    draws: ["small", "smallEnd", "smallRest", "smallWords", "smallName"],
  },
};

export const plateTileStates: Record<
  string,
  { props: PlateTileProps; draws: Part[] }
> = {
  "a link that stops working": {
    props: {
      words: "app.frapp.live/join?token=7kq2",
      line: "Works until Saturday, January 2",
      end: "Copy",
    },
    draws: ["held", "tile", "tileWords", "until"],
  },
  "a photo to add": {
    props: { words: "Add a photo", lead: "Camera", end: "Required" },
    draws: ["held", "tile", "tileWords"],
  },
  "one that doesn't": {
    props: { words: "app.frapp.live/join?token=7kq2" },
    draws: ["held", "tile", "tileWords"],
  },
};
