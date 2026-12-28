import type { menuRowLook } from "./menu-row.look";
import type { MenuRowSaid, MenuRowSteps, OptionSaid } from "./menu-row.model";

type Part = keyof typeof menuRowLook.parts;

/** Every way a row reads, the parts both drawings show, and its symbols. */
export const menuRowStates: Record<
  string,
  {
    props: MenuRowSaid & MenuRowSteps;
    draws: Part[];
    symbols: string[];
    /** The dot that says something new is behind it. */
    dot?: true;
  }
> = {
  "something to do": {
    props: { label: "Copy link", icon: "link" },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["link"],
  },
  "with what it means": {
    props: { label: "Mentions", icon: "mention", detail: "Only your name" },
    draws: ["row", "symbol", "words", "label", "detail"],
    symbols: ["mention"],
  },
  "with a word at its end": {
    props: { label: "For an hour", icon: "presence", hint: "7:00 PM" },
    draws: ["row", "symbol", "words", "label", "hint"],
    symbols: ["presence"],
  },
  "the one chosen": {
    props: { label: "Name", icon: "people", checked: true },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["people", "check"],
  },
  "one not chosen": {
    props: { label: "Newest", icon: "calendar", checked: false },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["calendar"],
  },
  "with something new behind it": {
    props: { label: "What's new", icon: "news", unread: true },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["news"],
    dot: true,
  },
  "somewhere else": {
    props: { label: "Open in Drive", icon: "folder", opens: true },
    draws: ["row", "symbol", "words", "label", "end"],
    symbols: ["folder", "opens"],
  },
  "to a list of its own": {
    props: { label: "Notifications", icon: "notifications", steps: "in" },
    draws: ["row", "symbol", "words", "label", "end"],
    symbols: ["notifications", "open"],
  },
  "to a list, and chosen": {
    props: {
      label: "Do not disturb",
      icon: "presence",
      checked: true,
      steps: "in",
    },
    draws: ["row", "symbol", "words", "label", "end"],
    symbols: ["presence", "check", "open"],
  },
  "the way back": {
    props: { label: "Notifications", icon: "back", steps: "back" },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["back"],
  },
  "destroys something": {
    props: { label: "Delete event", icon: "delete", danger: true },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["delete"],
  },
  "not right now": {
    props: { label: "Move", icon: "folder", disabled: true },
    draws: ["row", "symbol", "words", "label"],
    symbols: ["folder"],
  },
};

/** What only a row in a list to pick from says. */
export const optionStates: Record<
  string,
  { props: OptionSaid; draws: Part[]; symbols: string[] }
> = {
  "told apart by what follows its name": {
    props: { label: "Maya Kim", after: "Recruitment Chair" },
    draws: ["row", "words", "label", "after"],
    symbols: [],
  },
  "a task past its day": {
    props: { label: "Book the van", after: "Due December 4", late: true },
    draws: ["row", "words", "label", "late", "after"],
    symbols: ["problem"],
  },
  "a task that is done": {
    props: { label: "Pay the deposit", after: "Done", quiet: true },
    draws: ["row", "words", "label", "after"],
    symbols: [],
  },
};
