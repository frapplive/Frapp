import type { prospectLook } from "./prospect.look";
import type { OpenedProspectProps, ProspectCardProps } from "./prospect.model";

type Part = keyof typeof prospectLook.parts;

/**
 * Every state somebody can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const prospectCardStates: Record<
  string,
  { props: ProspectCardProps; draws: Part[] }
> = {
  "one to reach out to": {
    props: {
      initials: "BW",
      color: "teal",
      name: "Ben Walsh",
      line: "Ask about Saturday",
    },
    draws: ["frame", "stub", "initials", "body", "words", "name", "line"],
  },
  "one gone quiet": {
    props: {
      initials: "LP",
      color: "sky",
      name: "Leo Park",
      line: "Last contact June 14",
      late: true,
    },
    draws: ["frame", "stub", "initials", "body", "words", "name", "line"],
  },
  "one on a board": {
    props: {
      initials: "SR",
      color: "lime",
      name: "Sam Rivera",
      line: "Contacted Thursday",
      end: "Devin",
      small: true,
    },
    draws: [
      "frame",
      "stub",
      "initials",
      "body",
      "words",
      "name",
      "line",
      "end",
    ],
  },
  "one with nothing said": {
    props: { initials: "TJ", color: "plain", name: "Theo Jensen" },
    draws: ["frame", "stub", "initials", "body", "words", "name"],
  },
};

const HEAD = ["sheet", "side", "sideWords", "main", "head", "title"] as const;

export const openedProspectStates: Record<
  string,
  { props: OpenedProspectProps; draws: Part[] }
> = {
  "one of yours": {
    props: {
      initials: "BW",
      color: "teal",
      name: "Ben Walsh",
      by: "Your prospect · Class of 2029",
      rating: { average: "4.0", from: "from 5 ratings" },
      track: { at: 3, of: 5, stage: "Met", next: "Next: Engaged" },
      menu: "More",
    },
    draws: [
      ...HEAD,
      ...(["by", "track", "steps"] as const),
      ...(["step", "step", "step", "step", "step"] as const),
      ...(["stages", "stageNow", "stage", "next", "menu"] as const),
    ],
  },
  "one with no more stages, on a small phone": {
    props: {
      initials: "SR",
      color: "amber",
      name: "Sam Rivera",
      track: { at: 2, of: 2, stage: "Bid given Monday" },
      narrow: true,
    },
    draws: [
      ...HEAD,
      ...(["track", "steps", "step", "step"] as const),
      ...(["stages", "stageNow", "stage"] as const),
    ],
  },
  "one with no stage, in their own color": {
    props: {
      initials: "NA",
      tint: "#f47fa4",
      name: "Noor Avery",
      by: "Class of 2030",
      stands: "Signed up today",
    },
    draws: [...HEAD, "by", "stands"],
  },
  "one closed": {
    props: {
      initials: "GP",
      color: "plain",
      name: "Gus Perry",
      by: "Added by you",
      stands: "Closed, not interested",
      menu: "More",
    },
    draws: [...HEAD, "by", "stands", "menu"],
  },
};
