const PAGE = <path d="M-44-50H22V46H-44Z" transform="rotate(-7)" />;
const HANDLE = "M29 31 52 55";

/** A magnifying glass on a line of the minutes: an answer. */
export function Magnifier() {
  return (
    <>
      <g fill="#fffaf0">{PAGE}</g>
      <g fill="none" strokeLinecap="round">
        <g transform="rotate(-7)">
          <path d="M-34-38H4" stroke="#6a56c0" strokeWidth="6" />
          <path
            d="M-34-24H12M-34-14H6M-34-4H12M-34 6H-4M-34 26H12M-34 36H0"
            stroke="#c9bda4"
            strokeWidth="4"
          />
        </g>
        <path d={HANDLE} stroke="#8a5a2f" strokeWidth="12" />
        <circle cx="10" cy="11" r="30" fill="#fdf3d2" />
        <path d="M-10 5H28M-10 17H16" stroke="#e0a63a" strokeWidth="8" />
        <circle
          cx="10"
          cy="11"
          r="30"
          fill="#bfe3ea"
          fillOpacity=".22"
          stroke="#e0b04e"
          strokeWidth="7"
        />
        <path d="M-8-3Q-4-12 6-14" stroke="#fff" strokeWidth="4" opacity=".9" />
      </g>
    </>
  );
}

export function MagnifierShadow() {
  return (
    <>
      {PAGE}
      <circle cx="10" cy="11" r="33" />
      <path d={HANDLE} stroke="#000" strokeWidth="12" strokeLinecap="round" />
    </>
  );
}
