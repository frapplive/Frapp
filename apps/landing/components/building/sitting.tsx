import { UpperBody } from "./standing";
import { SHIRTS } from "./shirts";

/** Somebody sitting on a step, seen from the front. The seat is at -64, and their shoes hang below it. */
export function Seated({ who, trousers }: { who: string; trousers: string }) {
  return (
    <>
      <path
        d="M-39-60h32v54h-32ZM7-60h32v54H7Z"
        fill={`color-mix(in srgb, ${trousers}, #000 24%)`}
      />
      <path
        d="M-43-8h38v11q0 3-3 3h-32q-3 0-3-3ZM5-8h38v11q0 3-3 3H8q-3 0-3-3Z"
        fill="#17121f"
      />
      <UpperBody who={who} shirt={SHIRTS[who]} />
      <path
        d="M-42-66q0-15 18-15t19 15v16q0 5-5 5h-27q-5 0-5-5ZM5-66q0-15 19-15t18 15v16q0 5-5 5H10q-5 0-5-5Z"
        fill={trousers}
      />
    </>
  );
}

/** The same person cut out on their own. */
export function Sitting({
  className,
  who,
  trousers,
}: {
  className?: string;
  who: string;
  trousers: string;
}) {
  return (
    <svg className={className} viewBox="-60 -236 120 246" aria-hidden="true">
      <Seated who={who} trousers={trousers} />
    </svg>
  );
}
