import { useId } from "react";
import { FarBuilding } from "../building/night";

/** The stars, by how wide each is. A line with no length and a round end is a dot. */
const STARS = [
  [
    2,
    "M95 184h0M102 189h0M216 51h0M239 110h0M159 88h0M217 173h0M73 179h0M203 81h0",
  ],
  [2.6, "M178 106h0M165 174h0M97 37h0M107 90h0M121 134h0M94 39h0M96 98h0"],
  [
    3.4,
    "M59 55h0M145 176h0M188 112h0M92 160h0M222 105h0M203 49h0M90 57h0M181 160h0M126 164h0M66 45h0M67 51h0",
  ],
] as const;

/** The front door open on the lawn at night, with the rest of campus across it. */
export function FrontDoor({ className }: { className?: string }) {
  const sky = useId();
  return (
    <svg className={className} viewBox="16 0 346 472" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14112b" />
          <stop offset=".72" stopColor="#4a3560" />
          <stop offset="1" stopColor="#8a5560" />
        </linearGradient>
      </defs>
      <path d="M22 6h256v464H22Z" fill="#f0e3cd" />
      <path d="M36 20h228v450H36Z" fill="#c9b699" />
      {/* What you see through it stops at the frame. */}
      <svg x="40" y="24" width="220" height="446" viewBox="40 24 220 446">
        <path d="M40 24h220v330H40Z" fill={`url(#${sky})`} />
        <g stroke="#fff" strokeLinecap="round" opacity=".68">
          {STARS.map(([width, dots]) => (
            <path key={width} d={dots} strokeWidth={width} />
          ))}
        </g>
        <circle cx="208" cy="76" r="17" fill="#ffeec2" />
        <g transform="translate(26 276) scale(.42)">
          <FarBuilding />
        </g>
        <path d="M40 338h220v132H40Z" fill="#234540" />
        <path d="M128 338h34l66 132H62Z" fill="#d9c3a0" />
        <path d="M128 338h34l6 12h-46Z" fill="#f0dcb8" />
      </svg>
      <path d="M260 24 356 4v480l-96-14Z" fill="#9c4a33" />
      <path
        d="M274 48l66-13v170l-66 3ZM274 232l66-2v196l-66-6Z"
        fill="#7d3825"
      />
      <circle cx="346" cy="252" r="6" fill="#f4cb63" />
      <path
        d="M260 24 356 4h3v480h-3"
        fill="none"
        stroke="#b9634a"
        strokeWidth="3"
      />
    </svg>
  );
}
