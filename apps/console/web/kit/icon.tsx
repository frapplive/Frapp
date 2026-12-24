/** The console's line icons, each one path on a 24 by 24 grid (the server pages' drawings, src/http/pages.ts, with a row of lines for Queue, sliders for Settings, six dots for a row's grip, three stacked dots for a row's ⋮ menu, an arrow for a plan's before → after, Back, New and Filter for the Playbook, Copy with the check it turns into once copied, an agent's account, a row's open chevron, a dialog's close, and the Work page's plan, merged, clock and tie). */
const ICONS = {
  mark: "M6 8l4 4-4 4M13 16h5",
  find: "M17.5 11a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0zM16 16l4.5 4.5",
  queue: "M4 6h16M4 12h16M4 18h10",
  roadmap: "M4 6h9M8 12h12M4 18h7",
  pulls: "M6 8a2 2 0 100-4 2 2 0 000 4zM6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4zM6 8v8M18 16V9a2 2 0 00-2-2h-3M15 4l-3 3 3 3",
  metrics: "M4 20h16M7 16v-4M12 16V6M17 16v-7",
  members: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3.5 3.5 0 010 6.5M18 14.8c1.9.8 3 2.7 3 5.2",
  health: "M3 12h4l2.5-6 4 12 2.5-6h5",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 100-4 2 2 0 000 4zM8 19a2 2 0 100-4 2 2 0 000 4z",
  gateway: "M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4",
  playbook: "M7 3h11a1 1 0 011 1v16H7a2 2 0 01-2-2V5a2 2 0 012-2zM5 18a2 2 0 012-2h12M9 7.5h6",
  signout: "M10 4H6a1 1 0 00-1 1v14a1 1 0 001 1h4M15 8l4 4-4 4M19 12H10",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  kebab: "M12 5h.01M12 12h.01M12 19h.01",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  out: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M15 5l-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  filter: "M4 6h16M7 12h10M10 18h4",
  copy: "M10 9h9a1 1 0 011 1v9a1 1 0 01-1 1h-9a1 1 0 01-1-1v-9a1 1 0 011-1zM5 15H4.5A1.5 1.5 0 013 13.5V5a1 1 0 011-1h9a1 1 0 011 1v1",
  check: "M5 12.5l4.5 4.5L19 7.5",
  agents: "M12 3v4M6 7h12a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V9a2 2 0 012-2zM9 12.5v1.5M15 12.5v1.5",
  open: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6L6 18",
  // The Work page's row symbols (#7420): a plan's page, a merged pull request's branches meeting, an agent's clock, and a wait's hook.
  plan: "M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h6M9.5 16h6",
  merged: "M6 8a2 2 0 100-4 2 2 0 000 4zM6 20a2 2 0 100-4 2 2 0 000 4zM18 14a2 2 0 100-4 2 2 0 000 4zM6 8v8M6 8c0 3 3 4 10 4",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
  tie: "M7 4v7a4 4 0 004 4h8M16 12l3 3-3 3",
} as const;

export type IconName = keyof typeof ICONS;

/** An icon. With a `label` it is an image a screen reader names; without one it is decoration beside words that already say it. */
export function Icon({ name, label, className }: { name: IconName; label?: string; className?: string }) {
  const said = label ? ({ role: "img", "aria-label": label } as const) : ({ "aria-hidden": true } as const);
  return (
    <svg viewBox="0 0 24 24" className={className} {...said}>
      {label ? <title>{label}</title> : null}
      <path d={ICONS[name]} />
    </svg>
  );
}
