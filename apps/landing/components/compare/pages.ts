import { ROUTES } from "../../lib/site";
import type { ThingName } from "./things/sheet";

export type Other = "groupme" | "discord";

type Row = {
  label: string;
  /** Who has it: the other app, and Frapp. */
  other: boolean;
  frapp: boolean;
  /** What it is on the board, on a blanket and in a box. */
  thing: ThingName;
};

/** What the other apps don't have: a row on both boards, and a moving box. */
export const ONLY_FRAPP = [
  {
    thing: "clipboard",
    label: "Required events, with attendance",
    box: { title: "Attendance", say: "See who came.", href: ROUTES.events },
  },
  {
    thing: "notes",
    label: "Tasks with an owner and a due date",
    box: {
      title: "Tasks",
      say: "Claim one, or hand one out.",
      href: ROUTES.tasks,
    },
  },
  {
    thing: "recorder",
    label: "Minutes, drafted from a recording",
    box: {
      title: "Meetings",
      say: "Record it and get the minutes.",
      href: ROUTES.meetings,
    },
  },
  {
    thing: "folders",
    label: "Documents in folders",
    box: {
      title: "Documents",
      say: "Every file in its folder.",
      href: ROUTES.documents,
    },
  },
  {
    thing: "magnifier",
    label: "Answers from your minutes and files",
    box: {
      title: "Ask",
      say: "Find out what the chapter decided.",
      href: ROUTES.ask,
    },
  },
] as const satisfies readonly {
  thing: ThingName;
  label: string;
  box: { title: string; say: string; href: string };
}[];

const both = (thing: ThingName, label: string): Row => ({
  label,
  other: true,
  frapp: true,
  thing,
});
const theirs = (thing: ThingName, label: string): Row => ({
  label,
  other: true,
  frapp: false,
  thing,
});
const ours: Row[] = ONLY_FRAPP.map(({ thing, label }) => ({
  label,
  other: false,
  frapp: true,
  thing,
}));

/*
 * Checked on 2026-12-25 against GroupMe's and Discord's own help pages and
 * posts; check a cell again on the day it changes. GroupMe ended its SMS mode
 * in August 2026 (its post on X), and still has calls, topics, polls, pins, a
 * calendar and chat summaries. Discord has events, roles, threads, polls,
 * pins, voice, screen sharing, bots and an app directory.
 */
export const COMPARE_PAGES: Record<
  Other,
  { name: string; href: string; rows: readonly Row[] }
> = {
  groupme: {
    name: "GroupMe",
    href: ROUTES.compareGroupMe,
    rows: [
      both("cups", "Group chat and direct messages"),
      both("signs", "Topics or channels"),
      both("ballot", "Polls and pinned messages"),
      both("calendar", "Events on a calendar"),
      both("postcard", "A summary of what you missed"),
      ...ours,
      theirs("headset", "Voice and video calls"),
    ],
  },
  discord: {
    name: "Discord",
    href: ROUTES.compareDiscord,
    rows: [
      both("cups", "Channels and direct messages"),
      both("spool", "Threads, reactions and pins"),
      both("ballot", "Polls"),
      both("calendar", "Events"),
      both("keys", "Roles that decide who sees a channel"),
      ...ours,
      theirs("headset", "Voice channels and screen sharing"),
      theirs("robot", "Bots and add-on apps"),
    ],
  },
};

/** What an app has laid out on its blanket: a thing for every tick. Pins share a row, so they lie by the ballot box. */
export const laidOut = (other: Other, app: "other" | "frapp"): ThingName[] =>
  COMPARE_PAGES[other].rows
    .filter((row) => row[app])
    .flatMap(({ thing }) => (thing === "ballot" ? [thing, "pins"] : [thing]));
