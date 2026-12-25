import { tintFor, YOU } from "./people";

/**
 * Somebody sitting, facing you, with their initials for a face. The origin is
 * just over the middle of their head, and `to` is how far down they show.
 */
export function Bust({
  who,
  to,
  shirt,
}: {
  who: string;
  to: number;
  shirt?: string;
}) {
  const tint = tintFor(who);
  const you = who === YOU;
  return (
    <>
      <path
        d={`M-52 ${to}V126c0-28 20-42 44-43h16c24 1 44 15 44 43V${to}Z`}
        fill={shirt ?? tint.shirt}
      />
      <path d="M-11 66h22v18q-11 10-22 0Z" fill={tint.back} />
      <circle
        cy="38"
        r="34"
        fill={tint.back}
        stroke={tint.front}
        strokeWidth={you ? 2.6 : 2}
      />
      <text
        y={you ? 44 : 45}
        fill={tint.front}
        fontSize={you ? 17.5 : 19}
        fontWeight="600"
        textAnchor="middle"
      >
        {who}
      </text>
    </>
  );
}

/** The same person cut out on their own, standing behind something. */
export function Person({
  className,
  who,
  shirt,
}: {
  className?: string;
  who: string;
  shirt?: string;
}) {
  return (
    <svg className={className} viewBox="-65 0 130 139" aria-hidden="true">
      <Bust who={who} to={139} shirt={shirt} />
    </svg>
  );
}
