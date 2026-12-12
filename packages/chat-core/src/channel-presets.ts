/**
 * One-tap starter channel presets offered in the New channel sheet on mobile
 * and web so officers can spin up common topic channels in a tap.
 */
export interface ChannelStarterPreset {
  /** Slug filled into the channel name field (without `#`). */
  name: string;
  /** Short purpose line filled into the description field. */
  description: string;
}

export const CHANNEL_STARTER_PRESETS: readonly ChannelStarterPreset[] = [
  {
    name: "exec-board",
    description: "Officer coordination, agendas, and chapter business.",
  },
  {
    name: "rush",
    description: "Recruitment planning, events, and candidate updates.",
  },
  {
    name: "philanthropy",
    description: "Service projects, fundraisers, and volunteer sign-ups.",
  },
  {
    name: "social",
    description: "Mixers, formals, and chapter social events.",
  },
] as const;
