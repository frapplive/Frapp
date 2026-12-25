/** What gets left on the tables in the building. */

export function Papers({
  className,
  tab = false,
}: {
  className?: string;
  /** A red tab sticking out of the top one. */
  tab?: boolean;
}) {
  return (
    <svg className={className} viewBox="0 0 92 20" aria-hidden="true">
      <path d="M4 14h80v6H4Z" fill="#cfc4b2" />
      <path d="M0 8h82v6H0Z" fill="#efe6d6" />
      <path d="M8 2h80v6H8Z" fill="#fbf5ea" />
      {tab && <path d="M60-2h26v4H60Z" fill="#c0603f" />}
    </svg>
  );
}

export function Mug({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 34 30" aria-hidden="true">
      <path
        d="M24 8h3a6 6 0 0 1 0 13h-3"
        fill="none"
        stroke="#e9dfcf"
        strokeWidth="3.5"
      />
      <path d="M3 2h22v23q0 5-5 5H8q-5 0-5-5Z" fill="#f3ebdd" />
      <path d="M3 2h22v5H3Z" fill="#d8ccb8" />
    </svg>
  );
}
