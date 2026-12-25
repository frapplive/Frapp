/** What goes through the mail tube: a cream cylinder with brass ends, lying around the origin. */
export function Capsule() {
  return (
    <>
      <rect x="-28" y="-12" width="56" height="24" rx="8" fill="#fbf4e2" />
      <path
        d="M-28-4q0-8 8-8h4v24h-4q-8 0-8-8ZM28-4q0-8-8-8h-4v24h4q8 0 8-8Z"
        fill="#d29a2a"
      />
      <path d="M-12-7h24" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </>
  );
}
