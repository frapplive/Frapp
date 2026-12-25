/** What's on the counter, on a drawing 160 wide and 74 tall. */

const TACOS = [8, 50, 92];

export function Tacos() {
  return (
    <>
      <path d="M6 60h148q-4 12-22 12H28Q10 72 6 60Z" fill="#efe6d6" />
      {TACOS.map((x) => (
        <g key={x} transform={`translate(${x})`}>
          <path d="M2 58q0-31 25-31t25 31Z" fill="#6fae5a" />
          <path d="M6 58q2-25 22-25t22 25Z" fill="#c0472f" />
          <path d="M8 60q0-26 24-26t24 26Z" fill="#f0c15c" />
          <path
            d="M14 60q0-20 18-20"
            fill="none"
            stroke="#d79f3c"
            strokeWidth="2"
          />
        </g>
      ))}
    </>
  );
}

/** From the bottom of the stack up. */
const PANCAKES = ["#c67f31", "#d7913f", "#c67f31", "#d7913f"];

export function Breakfast() {
  return (
    <>
      <path d="M2 60h156q-4 12-24 12H26Q6 72 2 60Z" fill="#efe6d6" />
      {PANCAKES.map((fill, i) => (
        <rect
          key={i}
          x={20 + (i % 2) * 3}
          y={50 - i * 9}
          width="78"
          height="10"
          rx="5"
          fill={fill}
        />
      ))}
      <path
        d="M24 23q36-12 72 0l2 16q-5 4-7-3l-3-8H50l-2 17q-5 6-8 0l-2-18Z"
        fill="#8f4a1a"
      />
      <rect x="50" y="10" width="20" height="11" rx="2" fill="#ffe9a8" />
      <path d="M106 60q-2-13 12-13 6-8 17-2 15 0 13 15Z" fill="#fffaf0" />
      <circle cx="127" cy="52" r="6.5" fill="#f6b73c" />
    </>
  );
}

export function Pasta() {
  return (
    <>
      <path d="M20 34h120q-2 38-42 38H62Q22 72 20 34Z" fill="#efe6d6" />
      <path d="M20 34h120l-1 7H21Z" fill="#d8ccb8" />
      <path
        d="M30 35q4-22 26-20 10-14 32-7 24-4 28 13 14 2 14 14Z"
        fill="#f2cf7c"
      />
      <path
        d="M42 33q10-16 26-8M62 21q18-10 32 4M84 32q12-14 30-4M50 26q22 12 44 2"
        fill="none"
        stroke="#d9a94c"
        strokeWidth="3"
      />
      <circle cx="70" cy="18" r="8" fill="#b9492f" />
      <circle cx="92" cy="22" r="7" fill="#a83e26" />
      <path d="M80 9l8-5 2 8Z" fill="#6fae5a" />
    </>
  );
}
