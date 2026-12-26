/** Two keys: roles, which open some channels and not others. */
export function Keys() {
  return (
    <>
      <g transform="rotate(-20)">
        <g fill="#e0b04e">
          <circle cx="-24" r="25" />
          <path d="M-4-7H54v14h-9v11H33V7h-8v9H14V7H-4Z" />
        </g>
        <circle cx="-31" r="8" fill="#6b4a14" />
      </g>
      <g transform="rotate(28) translate(-10 6)">
        <g fill="#9aa2b5">
          <circle cx="-24" r="19" />
          <path d="M-8-5H40V5h-7v9H23V5h-6v7H8V5H-8Z" />
        </g>
        <circle cx="-29" r="6" fill="#3c4055" />
      </g>
    </>
  );
}

export function KeysShadow() {
  return (
    <g transform="rotate(-20)">
      <circle cx="-24" r="25" />
      <path d="M-4-7H54V9H-4Z" />
    </g>
  );
}
