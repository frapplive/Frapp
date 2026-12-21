import { parseBareDateLocalNoon } from "@repo/formatting";

/**
 * The desk-calendar page drawn when an open day in Month's side pane has
 * nothing on it (Paul's ask of 2026-12-20, the one exception to EmptyLine's
 * "never a picture" rule). Theme greys only, matching `calendar-days`'s line
 * weight; no chapter colour, no motion.
 */
export function DayArt({ day }: { /** `YYYY-MM-DD`. */ day: string }) {
  const at = parseBareDateLocalNoon(day);
  const weekday = at
    ? at.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase()
    : "";
  const number = at ? String(at.getDate()) : "";

  return (
    <svg
      width="176"
      height="160"
      viewBox="0 0 176 160"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="fr:shrink-0"
    >
      {/* Back page offset */}
      <rect
        x="44"
        y="34"
        width="96"
        height="100"
        rx="14"
        className="fr:fill-pane fr:stroke-line"
        strokeWidth="1.75"
      />
      {/* Front desk-calendar page */}
      <rect
        x="36"
        y="26"
        width="96"
        height="100"
        rx="14"
        className="fr:fill-raised fr:stroke-line-strong"
        strokeWidth="1.75"
      />
      {/* Header divider */}
      <line
        x1="36"
        y1="54"
        x2="132"
        y2="54"
        className="fr:stroke-line"
        strokeWidth="1.75"
      />
      {/* Two binding rings */}
      <line
        x1="62"
        y1="16"
        x2="62"
        y2="34"
        className="fr:stroke-text-off"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="106"
        y1="16"
        x2="106"
        y2="34"
        className="fr:stroke-text-off"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Weekday small and clicked date large */}
      <text
        x="84"
        y="44"
        textAnchor="middle"
        className="fr:fill-text-faint fr:font-sans fr:text-caption fr:font-semibold"
      >
        {weekday}
      </text>
      <text
        x="84"
        y="102"
        textAnchor="middle"
        className="fr:fill-text-muted fr:font-sans fr:text-display-large fr:font-semibold fr:tabular-nums"
      >
        {number}
      </text>
      {/* Faint sparkles */}
      <path
        d="M22 44 L24 38 L26 44 L32 46 L26 48 L24 54 L22 48 L16 46 Z"
        className="fr:stroke-text-off"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M150 32 L151.5 27.5 L153 32 L157.5 33.5 L153 35 L151.5 39.5 L150 35 L145.5 33.5 Z"
        className="fr:stroke-text-off"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="152" cy="112" r="2.5" className="fr:fill-text-off" />
    </svg>
  );
}
