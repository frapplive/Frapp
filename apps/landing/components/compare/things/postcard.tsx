const CARD = (
  <rect x="-54" y="-36" width="108" height="74" rx="4" transform="rotate(-5)" />
);

/** A postcard from the chat: what you missed. */
export function Postcard() {
  return (
    <>
      <g fill="#fffaf0">{CARD}</g>
      <g transform="rotate(-5)" fill="none" strokeLinecap="round">
        <path d="M4-26V28" stroke="#c9bda4" strokeWidth="2.6" />
        <path
          d="M-44-22h38M-44-10h34M-44 2h38M-44 14h22"
          stroke="#6a56c0"
          strokeWidth="5"
        />
        <path d="M14 6h32M14 16h32M14 26h20" stroke="#c9bda4" strokeWidth="4" />
        <path d="M26-28h20v24H26Z" fill="#d9534a" />
        <path d="M29-10l5-8 4 5 3-3 3 6Z" fill="#fffaf0" />
        <path
          d="M8-22q5-5 10 0t10 0M8-14q5-5 10 0t10 0"
          stroke="#3c4055"
          strokeOpacity=".5"
          strokeWidth="2"
        />
      </g>
    </>
  );
}

export function PostcardShadow() {
  return CARD;
}
