/** Brass posts, `apart` from each other, with a red rope between them. */
export function Rope({
  className,
  posts,
  apart,
}: {
  className?: string;
  posts: number;
  apart: number;
}) {
  const places = Array.from({ length: posts }, (_, i) => 20 + i * apart);
  const width = 40 + (posts - 1) * apart;
  return (
    <svg className={className} viewBox={`0 0 ${width} 110`} aria-hidden="true">
      {places.slice(1).map((x) => (
        <g key={x} fill="none">
          <path
            d={`M${x - apart} 24q${apart / 2} 52 ${apart} 0`}
            stroke="#8f2233"
            strokeWidth="9"
          />
          <path
            d={`M${x - apart} 22q${apart / 2} 51 ${apart} 0`}
            stroke="#c23a4c"
            strokeWidth="3"
          />
        </g>
      ))}
      {places.map((x) => (
        <g key={x} transform={`translate(${x})`}>
          <ellipse cy="103" rx="17" ry="5" fill="#a77d2e" />
          <path d="M0 101V20" stroke="#d6ab55" strokeWidth="7" />
          <path
            d="M-1.5 98V22"
            stroke="#ffe9b0"
            strokeOpacity=".7"
            strokeWidth="1.8"
          />
          <circle cy="15" r="8" fill="#e9c06a" />
        </g>
      ))}
    </svg>
  );
}
