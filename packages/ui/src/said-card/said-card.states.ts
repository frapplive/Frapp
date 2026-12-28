import type { SaidCardProps } from "./said-card.model";

export const saidCardStates: Record<string, SaidCardProps> = {
  "a task sent back": {
    title: "Sent back to you",
    quote: "The receipt is missing.",
    meta: "Tess Vaughn, 2 hours ago",
  },
  "an excuse, and how it stands": {
    title: "You asked to be excused",
    quote: "I have an exam.",
    meta: "Sent Tuesday at 4 PM",
    detail: "Waiting for the president",
  },
  "nothing in their own words": {
    title: "Sent back to you",
    meta: "Tess Vaughn, 2 hours ago",
  },
  "with more than words": {
    title: "Jordan Ellis marked this done",
    quote: "All set.",
    holds: "more",
  },
};
