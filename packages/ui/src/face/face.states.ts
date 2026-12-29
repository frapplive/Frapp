import { faceTint } from "@repo/theme/tokens";
import type { faceLook } from "./face.look";
import type { FaceProps } from "./face.model";

type State = {
  props: FaceProps;
  /** Its parts before any photo has loaded, in the order they are laid. */
  draws: (keyof typeof faceLook.parts)[];
};

/** Every state a face can be in, and the parts both drawings must show. */
export const faceStates: Record<string, State> = {
  "a person": {
    props: { name: "Maya Kim", tint: faceTint[1] },
    draws: ["frame", "letters"],
  },
  "a person with a photo": {
    props: {
      name: "Maya Kim",
      tint: faceTint[1],
      src: "/brand/system-avatar.png",
    },
    draws: ["frame", "photo"],
  },
  "a person who is away": {
    props: { name: "Tess Vaughn", tint: faceTint[2], away: "Idle" },
    draws: ["frame", "fill", "letters"],
  },
  "away, with a photo": {
    props: {
      name: "Maya Kim",
      tint: faceTint[1],
      src: "/brand/system-avatar.png",
      away: "Idle",
    },
    draws: ["frame", "fill", "photo"],
  },
  "a person whose name isn't said": {
    props: { name: "Another chapter", tint: faceTint[3], symbol: "person" },
    draws: ["frame"],
  },
  "in a reply's quote": {
    props: { name: "Maya Kim", tint: faceTint[1], size: "tiny" },
    draws: ["frame"],
  },
  "small, as one of several": {
    props: { name: "Sam Whitlock", tint: faceTint[4], size: "small" },
    draws: ["frame", "letters"],
  },
  "at the head of a row": {
    props: { name: "Sam Whitlock", tint: faceTint[4], size: "medium" },
    draws: ["frame", "letters"],
  },
  "as the thing being answered": {
    props: { name: "Sam Whitlock", tint: faceTint[4], size: "large" },
    draws: ["frame", "letters"],
  },
  "in a row of people": {
    props: { name: "Sam Whitlock", tint: faceTint[4], size: "strip" },
    draws: ["frame", "letters"],
  },
  "on a name card": {
    props: { name: "Sam Whitlock", tint: faceTint[4], size: "card" },
    draws: ["frame", "letters"],
  },
  "a thing": {
    props: { name: "Bylaws", shape: "thing", symbol: "folder", size: "medium" },
    draws: ["frame"],
  },
  "a notice": {
    props: { name: null, shape: "notice", symbol: "event", size: "medium" },
    draws: ["frame"],
  },
  "Frapp's own mark": {
    props: {
      name: "Frapp",
      shape: "thing",
      size: "medium",
      src: "/brand/system-avatar.png",
      gold: true,
    },
    draws: ["frame", "photo", "gold"],
  },
  "a notification's kind, as a mark": {
    props: { name: "Maya Kim", tint: faceTint[5], size: "medium", badge: "@" },
    draws: ["frame", "letters", "badge", "mark"],
  },
  "a notification's kind, in a panel": {
    props: {
      name: "Maya Kim",
      tint: faceTint[5],
      size: "medium",
      badge: "@",
      on: "float",
    },
    draws: ["frame", "letters", "badge", "mark"],
  },
  "someone at another chapter": {
    props: {
      name: "Maya Kim",
      tint: faceTint[1],
      size: "medium",
      chapter: { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#2f8f5b" },
    },
    draws: ["frame", "letters", "chapter", "said"],
  },
  "someone at another chapter, in a panel": {
    props: {
      name: "Sam Whitlock",
      tint: faceTint[4],
      size: "medium",
      chapter: { name: "Sigma Chi", mark_text: "SIGCHI", color: "#8c2f4b" },
      on: "float",
    },
    draws: ["frame", "letters", "chapter", "said"],
  },
  "nobody known yet": { props: { name: null }, draws: ["frame"] },
};
