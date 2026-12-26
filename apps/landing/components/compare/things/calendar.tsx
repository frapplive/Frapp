const PAGE = "M-46-40H46V48H-46Z";
const DAYS = Array.from({ length: 20 }, (_, i) => ({
  x: +(-37 + (i % 5) * 15.6).toFixed(1),
  y: +(-9 + Math.floor(i / 5) * 13.6).toFixed(1),
}));
/** The one with something on. */
const EVENT = 13;
const day = ({ x, y }: { x: number; y: number }) => `M${x} ${y}h11v9h-11Z`;

/** A wall calendar with an event on it. */
export function Calendar() {
  return (
    <>
      <path d={PAGE} fill="#fffaf0" />
      <path d="M-46-40H46V-18H-46Z" fill="#d9534a" />
      <path
        d="M-26-47v12M26-47v12"
        stroke="#241f2c"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path d={DAYS.map(day).join("")} fill="#d8ccb2" />
      <path d={day(DAYS[EVENT]!)} fill="#e0a63a" />
    </>
  );
}

export function CalendarShadow() {
  return <path d={PAGE} />;
}
