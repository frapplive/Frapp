const EARS = (
  <>
    <rect x="-54" y="2" width="26" height="42" rx="11" />
    <rect x="28" y="2" width="26" height="42" rx="11" />
  </>
);

/** A headset with a microphone: calls. */
export function Headset() {
  return (
    <>
      <g fill="none">
        <path
          d="M-40 14C-46-62 46-62 40 14"
          stroke="#aeb5c6"
          strokeWidth="11"
        />
        <path d="M-36 0C-38-46 38-46 36 0" stroke="#dfe3ec" strokeWidth="4" />
      </g>
      <g fill="#d9534a">{EARS}</g>
      <g fill="#2b2e3e">
        <rect x="-36" y="6" width="9" height="34" rx="4.5" />
        <rect x="27" y="6" width="9" height="34" rx="4.5" />
      </g>
      <path
        d="M-41 42q2 16 24 16"
        fill="none"
        stroke="#aeb5c6"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <ellipse cx="-13" cy="58" rx="9" ry="6" fill="#dfe3ec" />
    </>
  );
}

export function HeadsetShadow() {
  return EARS;
}
