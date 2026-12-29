import type { SeasonCardProps } from "./season-card.model";

const season: SeasonCardProps["season"] = {
  term: "Spring 2027",
  opens_at: "2026-12-07T17:00:00.000Z",
  closes_at: "2027-02-05T17:00:00.000Z",
  bid_window_opens_at: "2026-12-21T17:00:00.000Z",
  bid_window_closes_at: "2027-01-29T17:00:00.000Z",
  status: "open",
  pnm_retention_days: 365,
};
const stats = [
  { key: "signed-up", value: 66, label: "signed up" },
  { key: "week", value: 30, label: "this week" },
  { key: "bids-out", value: 16, label: "bids out" },
  { key: "joined", value: 4, label: "joined" },
];

export const seasonCardStates: Record<string, SeasonCardProps> = {
  "while bids go out": {
    season,
    stats,
    now: new Date("2026-12-28T17:00:00.000Z"),
  },
  "before it opens": {
    season,
    stats: stats.map((stat) => ({ ...stat, value: 0 })),
    now: new Date("2026-12-01T17:00:00.000Z"),
  },
  "with no days for bids": {
    season: {
      ...season,
      bid_window_opens_at: null,
      bid_window_closes_at: null,
    },
    stats,
    now: new Date("2027-01-04T17:00:00.000Z"),
  },
  "when it is over": {
    season,
    stats: [
      { key: "signed-up", value: 1284, label: "signed up" },
      { key: "bids", value: 402, label: "bids" },
      { key: "joined", value: 361, label: "joined" },
    ],
    now: new Date("2027-03-01T17:00:00.000Z"),
  },
};
