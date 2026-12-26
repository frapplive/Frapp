import type { nameCardLook } from "./name-card.look";
import type { NameCardProps } from "./name-card.model";

type Part = keyof typeof nameCardLook.parts;

/**
 * Every state a name card can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const nameCardStates: Record<
  string,
  { props: NameCardProps; draws: Part[] }
> = {
  "a member with everything": {
    props: {
      face: "SA",
      name: "Sam Abernathy",
      line: "Economics, 2028",
      status: { word: "Online", tone: "ok" },
      bio: "Runs the 5K. Ask me about the canopy tent.",
      roles: [
        { id: "a", name: "Philanthropy", color: "#7ac29a" },
        { id: "b", name: "Second floor", color: null },
      ],
      more: "2 more",
    },
    draws: [
      "frame",
      "head",
      "who",
      "name",
      "line",
      "status",
      "tone",
      "statusWord",
      "bio",
      "roles",
      "role",
      "roleDot",
      "roleWord",
      "role",
      "roleDot",
      "roleWord",
      "role",
      "roleWord",
    ],
  },
  "one an officer timed out": {
    props: {
      face: "GM",
      name: "Grant Mackenzie",
      line: "Finance, 2028",
      status: { word: "Timed out, 42 minutes left", tone: "bad" },
    },
    draws: [
      "frame",
      "head",
      "who",
      "name",
      "line",
      "status",
      "tone",
      "statusWord",
    ],
  },
  "one with a menu in its corner": {
    props: { face: "DO", name: "Devin Okafor", menu: "More" },
    draws: ["frame", "head", "who", "name", "menu"],
  },
  "one who has said nothing about themselves": {
    props: { face: "MF", name: "Maximilian Featherstonehaugh" },
    draws: ["frame", "head", "who", "name"],
  },
  "one with no role yet, for an officer who can give one": {
    props: {
      face: "TV",
      name: "Theo Vance",
      roles: [{ id: "none", name: "No base role yet", color: null }],
      more: "Add role",
    },
    draws: [
      "frame",
      "head",
      "who",
      "name",
      "roles",
      "role",
      "roleDot",
      "roleWord",
      "role",
      "roleWord",
    ],
  },
};
