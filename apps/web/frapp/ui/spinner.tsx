import { cn } from "./cn";

const BOX = 20;
const LINE = 2;
const R = (BOX - LINE) / 2;
const AROUND = 2 * Math.PI * R;

/**
 * A small turning ring at the end of a row whose own thing is on its way (a
 * file going up). It stands in room the row already has, so nothing moves
 * when it comes or goes, and it is silent: the row says what is happening.
 * Still for whoever asked for less motion. The phone's twin is
 * `apps/mobile/frapp/ui/spinner.tsx`.
 */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${BOX} ${BOX}`}
      className={cn(
        "fr:size-icon fr:shrink-0 fr:animate-spin fr:motion-reduce:animate-none",
        className,
      )}
    >
      <circle
        cx={BOX / 2}
        cy={BOX / 2}
        r={R}
        fill="none"
        strokeWidth={LINE}
        className="fr:stroke-text-off"
      />
      <circle
        cx={BOX / 2}
        cy={BOX / 2}
        r={R}
        fill="none"
        strokeWidth={LINE}
        strokeLinecap="round"
        strokeDasharray={`${AROUND / 3} ${AROUND}`}
        className="fr:stroke-text"
      />
    </svg>
  );
}
