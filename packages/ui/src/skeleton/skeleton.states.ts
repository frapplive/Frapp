import type { skeletonLook } from "./skeleton.look";
import type {
  SkeletonControlProps,
  SkeletonFaceProps,
  SkeletonHeadingProps,
  SkeletonLineProps,
  SkeletonRowProps,
  SkeletonTicketProps,
  SkeletonWordsProps,
} from "./skeleton.model";

type Part = keyof typeof skeletonLook.parts;
type States<P> = Record<string, { props: P; draws: Part[] }>;

/** Every loading shape there is, and the parts both drawings must show. */
export const skeletonLineStates: States<SkeletonLineProps> = {
  "a row's title": { props: {}, draws: ["line"] },
  "a line under it": {
    props: { size: "meta", width: "short" },
    draws: ["line"],
  },
  "a large name": {
    props: { size: "display", width: "long" },
    draws: ["line"],
  },
};

export const skeletonWordsStates: States<SkeletonWordsProps> = {
  "a page's name": {
    props: { size: "pageName", width: "long" },
    draws: ["words", "line"],
  },
  "a name over a page": {
    props: { size: "displayLarge", width: "long" },
    draws: ["words", "line"],
  },
  "a card's name": { props: { size: "display" }, draws: ["words", "line"] },
  "a figure over its label": {
    props: { size: "heading", centered: true },
    draws: ["words", "line"],
  },
  "a title": { props: { size: "title" }, draws: ["words", "line"] },
  "a name under a face": {
    props: { size: "label", centered: true },
    draws: ["words", "line"],
  },
  "a label": { props: { size: "label" }, draws: ["words", "line"] },
  "a line of words": { props: { width: "full" }, draws: ["words", "line"] },
  "a small line": {
    props: { size: "meta", width: "short" },
    draws: ["words", "line"],
  },
};

export const skeletonFaceStates: States<SkeletonFaceProps> = {
  "in a line": { props: { size: "small" }, draws: ["face"] },
  "in a row": { props: {}, draws: ["face"] },
  "in the Directory": { props: { size: "large" }, draws: ["face"] },
  "in a strip of people": { props: { size: "strip" }, draws: ["face"] },
  "on a name card": { props: { size: "card" }, draws: ["face"] },
};

export const skeletonRowStates: States<SkeletonRowProps> = {
  "a person": {
    props: { meta: true },
    draws: ["row", "face", "about", "words", "line", "words", "line"],
  },
  "a member": {
    props: { lead: "member", meta: true },
    draws: ["row", "face", "about", "words", "line", "words", "line"],
  },
  "a file": {
    props: { lead: "file", meta: true },
    draws: ["row", "face", "about", "words", "line", "words", "line"],
  },
  "a thing, on one line": {
    props: { lead: "thing", meta: false },
    draws: ["row", "face", "about", "words", "line"],
  },
  "a task": {
    props: { lead: "circle", meta: false },
    draws: ["row", "ring", "about", "words", "line"],
  },
  "words alone": {
    props: { lead: "none", meta: false, width: "long" },
    draws: ["row", "about", "words", "line"],
  },
};

export const skeletonTicketStates: States<SkeletonTicketProps> = {
  "an event's": { props: {}, draws: ["ticket"] },
  "the next one": { props: { next: true }, draws: ["ticket"] },
  "atop Chat": { props: { small: true }, draws: ["ticket"] },
  "a meeting's": { props: { meeting: true }, draws: ["ticket"] },
  "a plate's": { props: { plate: true }, draws: ["ticket"] },
};

export const skeletonControlStates: States<SkeletonControlProps> = {
  "across its line": { props: {}, draws: ["control"] },
  "a picker": { props: { size: "small", width: "picker" }, draws: ["control"] },
  "a pill": { props: { size: "chip", width: "pill" }, draws: ["control"] },
  "a switch": { props: { size: "switch", width: "mark" }, draws: ["control"] },
};

export const skeletonHeadingStates: States<SkeletonHeadingProps> = {
  "a section's": { props: {}, draws: ["heading", "line"] },
  "a day's": { props: { over: "day" }, draws: ["heading", "line"] },
};
