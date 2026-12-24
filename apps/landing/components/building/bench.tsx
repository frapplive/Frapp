import { Bust } from "./bust";

function Slat({
  y,
  height,
  fill = "#b97d53",
}: {
  y: number;
  height: number;
  fill?: string;
}) {
  return (
    <>
      <rect x="24" y={y} width="412" height={height} rx="4" fill={fill} />
      <rect x="24" y={y} width="412" height="4" rx="2" fill="#e3ab81" />
    </>
  );
}

type Sitting = { who: string; shirt?: string };

/** Two people on a wooden bench. */
export function Bench({
  className,
  people,
}: {
  className?: string;
  people: readonly [Sitting, Sitting];
}) {
  return (
    <svg className={className} viewBox="0 0 460 236" aria-hidden="true">
      {people.map(({ who, shirt }, i) => (
        <g key={who} transform={`translate(${160 + i * 124})`}>
          <path d="M-25 200h19v29h-19ZM6 200h19v29H6Z" fill="#4d4570" />
          <path d="M-29 227h23v7h-23ZM6 227h23v7H6Z" fill="#17121f" />
          <g transform="scale(.95)">
            <Bust who={who} to={212} shirt={shirt} />
          </g>
        </g>
      ))}
      <path d="M40 124h13v110H40ZM407 124h13v110h-13Z" fill="#6f4029" />
      <Slat y={126} height={19} />
      <Slat y={155} height={19} />
      <Slat y={190} height={15} fill="#9c6540" />
    </svg>
  );
}
