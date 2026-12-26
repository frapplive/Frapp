const BOX = "M-46-18H46V46H-46Z";

/** A ballot box with a vote going in: polls. */
export function Ballot() {
  return (
    <>
      <path d="M-20-54H20V-10H-20Z" fill="#fffaf0" />
      <path d={BOX} fill="#5a78c8" />
      <path d="M-46-18H46V-6H-46Z" fill="#7d97dc" />
      <rect x="-27" y="-15" width="54" height="6" rx="3" fill="#25335f" />
      <circle cy="20" r="14" fill="#fffaf0" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-9-36l6 7 12-13" stroke="#4c9a68" strokeWidth="4.5" />
        <path d="M-6 20l4 5 8-9" stroke="#5a78c8" strokeWidth="3.6" />
      </g>
    </>
  );
}

export function BallotShadow() {
  return <path d={BOX} />;
}
