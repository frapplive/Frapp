import type { rowLook } from "./row.look";
import type { RowSaid } from "./row.model";

type Part = keyof typeof rowLook.parts;

/** What a row is given here: words alone, which both apps take. */
export type RowState = RowSaid & {
  title: string;
  meta?: string;
  detail?: string;
  onOpen?: () => void;
};

const onOpen = () => {};

/** Every way a row reads, and the parts both drawings must show in it. */
export const rowStates: Record<
  string,
  { props: RowState; draws: Part[]; symbols?: string[] }
> = {
  "a name": {
    props: { title: "Maya Kim", size: "base" },
    draws: ["row", "title"],
  },
  "with its facts": {
    props: { title: "Maya Kim", size: "base", meta: "Treasurer · Junior" },
    draws: ["row", "title", "meta"],
  },
  "with a second line": {
    props: {
      title: "Quiet hours in the library",
      size: "base",
      meta: "Open · 12 votes",
      detail: "Suggested by Maya Kim",
    },
    draws: ["row", "title", "meta", "detail"],
  },
  "a long list's": {
    props: { title: "Philanthropy", size: "compact" },
    draws: ["row", "title"],
  },
  "a phone list's": {
    props: { title: "Maya Kim", size: "large", meta: "Treasurer" },
    draws: ["row", "title", "meta"],
  },
  "with something new": {
    props: {
      title: "Philanthropy",
      size: "base",
      emphasis: "unread",
      meta: "Bake sale moved to Friday",
    },
    draws: ["row", "title", "meta"],
  },
  "already read": {
    props: { title: "Philanthropy", size: "base", emphasis: "read" },
    draws: ["row", "title"],
  },
  late: {
    props: {
      title: "Order letters",
      size: "base",
      meta: "Due yesterday",
      metaTone: "warn",
    },
    draws: ["row", "title", "meta"],
  },
  "with what went wrong": {
    props: {
      title: "Points for a service hour",
      size: "base",
      meta: "Couldn't save",
      metaTone: "bad",
    },
    draws: ["row", "title", "meta"],
  },
  "a setting, whole": {
    props: {
      title: "Let people at Westfield State and Northgate Tech find me",
      size: "base",
      meta: "They see your name, photo, class, role and bio.",
      wrap: "whole",
    },
    draws: ["row", "title", "meta"],
  },
  "set to something": {
    props: { title: "Time zone", size: "base", value: "Eastern" },
    draws: ["row", "title", "value"],
  },
  "set to something, and opens": {
    props: { title: "Semester", size: "base", value: "Fall 2026", onOpen },
    draws: ["row", "title", "value", "arrow"],
    symbols: ["open"],
  },
  "counts what waits behind it, and opens": {
    props: {
      title: "Requests",
      size: "large",
      value: "2",
      label: "Requests, 2",
      onOpen,
    },
    draws: ["row", "title", "value", "arrow"],
    symbols: ["open"],
  },
  opens: {
    props: { title: "Maya Kim", size: "base", onOpen },
    draws: ["row", "title"],
  },
  "open beside the list": {
    props: { title: "Maya Kim", size: "base", current: true, onOpen },
    draws: ["row", "title"],
  },
  "destroys something": {
    props: { title: "Delete account", size: "base", danger: true, onOpen },
    draws: ["row", "title"],
  },
};
