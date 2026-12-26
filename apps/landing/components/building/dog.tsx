const COAT = "#d9a45b";
const DARK = "#b08044";
const LIGHT = "#eccc9a";

/** The dog, sitting up and looking to the right. The origin is on the ground under it. */
export function Dog() {
  return (
    <>
      <path
        d="M-40-10C-62-8-70-22-66-38"
        fill="none"
        stroke={COAT}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d="M-46 0C-54-36-40-64-18-86-8-97 16-98 26-84 33-66 28-32 30 0Z"
        fill={COAT}
      />
      <path d="M12-82C28-80 30-62 28-36 20-34 12-44 10-58Z" fill={LIGHT} />
      <path
        d="M-46-2C-52-28-30-42-12-32 2-24 4-10 0-2Z"
        fill={DARK}
        opacity=".55"
      />
      <rect x="-30" y="-10" width="38" height="10" rx="5" fill={LIGHT} />
      <path d="M11-50h15l3 42H13Z" fill={COAT} />
      <rect x="12" y="-10" width="24" height="10" rx="5" fill={LIGHT} />
      <path d="M4-92Q18-80 34-90L31-78Q18-70 5-80Z" fill="#c0392b" />
      <circle cx="21" cy="-73" r="4.5" fill="#fdc554" />
      <path
        d="M0-112C0-130 14-138 27-136 40-134 45-126 47-118L64-113Q69-111 68-104 67-94 56-93L40-92C30-84 0-88 0-112Z"
        fill={COAT}
      />
      <path
        d="M46-116 64-113Q69-111 68-104 67-94 56-93L44-94Q38-106 46-116Z"
        fill={LIGHT}
      />
      <g fill="#241712">
        <path d="M61-114q8 0 8 6t-7 5-6-5q0-6 5-6Z" />
        <circle cx="38" cy="-118" r="3.2" />
      </g>
      <path
        d="M50-98Q58-95 63-99"
        fill="none"
        stroke="#6b4320"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8-134C-10-132-14-108-8-94-4-86 10-90 13-104 15-116 18-126 8-134Z"
        fill={DARK}
      />
    </>
  );
}

/** The same dog, asleep. */
export function SleepingDog() {
  return (
    <>
      <ellipse cy="2" rx="104" ry="9" opacity=".3" />
      <path
        d="M-96-6C-100-52-62-70-18-70 34-70 74-58 84-26 88-8 80 0 66 0H-78C-90 0-95-2-96-6Z"
        fill={COAT}
      />
      <path
        d="M-96-6C-98-36-72-48-48-38-28-30-26-10-34 0H-78C-90 0-95-2-96-6Z"
        fill={DARK}
        opacity=".5"
      />
      <g fill="none" strokeWidth="13" strokeLinecap="round">
        <path d="M-92-6C-70 8-40 4-22-6" stroke={COAT} />
        <path d="M-26-7l8 2" stroke={LIGHT} />
      </g>
      <path
        d="M36-20C34-44 54-56 74-52 90-49 96-38 98-30L112-24Q118-21 116-13 114-3 102-2H58C44-2 37-8 36-20Z"
        fill={COAT}
      />
      <path
        d="M96-29 112-24Q118-21 116-13 114-3 102-2H90Q84-16 96-29Z"
        fill={LIGHT}
      />
      <ellipse cx="112" cy="-21" rx="5.5" ry="4.5" fill="#241712" />
      <path
        d="M76-28q7 6 14 1"
        fill="none"
        stroke="#241712"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M54-52C36-52 28-30 34-14 38-4 52-8 56-20 58-32 64-46 54-52Z"
        fill={DARK}
      />
      <rect x="60" y="-9" width="46" height="11" rx="5.5" fill={LIGHT} />
    </>
  );
}
