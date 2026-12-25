import { tintFor, YOU } from "./people";
import { SHIRTS } from "./shirts";

/** Somebody from the waist up, as high over the origin as when they stand on it. */
export function UpperBody({ who, shirt }: { who: string; shirt?: string }) {
  const tint = tintFor(who);
  const you = who === YOU;
  return (
    <>
      <path
        d="M-40-60v-62c0-24 16-36 35-37h10c19 1 35 13 35 37v62Z"
        fill={shirt ?? tint.shirt}
      />
      <path
        d="M-27-118v58M27-118v58"
        stroke="#000"
        strokeOpacity=".2"
        strokeWidth="1.6"
      />
      <path d="M-9-176H9v20q-9 8-18 0Z" fill={tint.back} />
      <circle
        cy="-200"
        r="31"
        fill={tint.back}
        stroke={tint.front}
        strokeWidth={you ? 2.6 : 2.2}
      />
      <text
        y="-193.4"
        fill={tint.front}
        fontSize={you ? 17 : 19}
        fontWeight="600"
        textAnchor="middle"
      >
        {who}
      </text>
    </>
  );
}

/** Somebody standing, 236 tall, with their feet at the origin. */
export function Standing({
  who,
  shirt,
  trousers = "#3d3556",
}: {
  who: string;
  shirt?: string;
  trousers?: string;
}) {
  return (
    <>
      <path d="M-25-68h21v62h-21ZM4-68h21v62H4Z" fill={trousers} />
      <path d="M-29-8h26v8h-26ZM3-8h26v8H3Z" fill="#17121f" />
      <UpperBody who={who} shirt={shirt} />
    </>
  );
}

/** Somebody standing over their own shadow, in the shirt they always wear. */
export function Someone({ who, trousers }: { who: string; trousers?: string }) {
  return (
    <>
      <ellipse cy="3" rx="52" ry="8" opacity=".3" />
      <Standing who={who} shirt={SHIRTS[who]} trousers={trousers} />
    </>
  );
}
