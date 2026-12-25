/** A soccer ball 32 across, with the origin in the middle of it. */
export function SoccerBall() {
  return (
    <>
      <circle r="16" fill="#fbf7ef" />
      <path d="M0-6.5 6.2-2 3.8 5.3H-3.8L-6.2-2Z" fill="#241d2b" />
      <path
        d="M0-6.5V-12M6.2-2l5.6-2M3.8 5.3l3.6 5M-3.8 5.3l-3.6 5M-6.2-2l-5.6-2"
        stroke="#241d2b"
        strokeWidth="1.7"
      />
      <path
        d="M-5-15.2Q0-11 5-15.2 0-17-5-15.2ZM15.9-1.5Q11.5-4 12.6-9.8 15.6-6 15.9-1.5ZM11 11.6Q7.5 9.6 5.2 15.1 9 13.9 11 11.6ZM-11 11.6Q-7.5 9.6-5.2 15.1-9 13.9-11 11.6ZM-15.9-1.5Q-11.5-4-12.6-9.8-15.6-6-15.9-1.5Z"
        fill="#241d2b"
      />
    </>
  );
}
