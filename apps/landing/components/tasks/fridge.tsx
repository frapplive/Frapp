import styles from "./kitchen.module.css";

/** The fridge, as big as `className` makes it, with a dish towel over the handle of the freezer under it. */
export function Fridge({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 520 700"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <ellipse cx="260" cy="700" rx="282" ry="13" opacity=".28" />
      <path d="M44 676h40v24H44ZM436 676h40v24h-40Z" fill="#2a2025" />
      <rect x="10" y="4" width="500" height="678" rx="34" fill="#5f9d8c" />
      <g fill="#9fd1c0">
        <rect x="18" y="10" width="484" height="508" rx="26" />
        <rect x="18" y="526" width="484" height="150" rx="26" />
      </g>
      <path
        d="M44 22h432q12 0 16 8H28q4-8 16-8ZM44 536h432q12 0 16 7H28q4-7 16-7Z"
        fill="#c4e6da"
      />
      <g fill="#f3f0ea">
        <rect
          className={styles.handle}
          x="472"
          y="196"
          width="17"
          height="190"
          rx="8.5"
        />
        <rect x="96" y="558" width="328" height="15" rx="7.5" />
      </g>
      <path d="M118 555h102v112H118Z" fill="#f6efe0" />
      <path
        d="M134 566v96M148 566v96M190 566v96M204 566v96"
        stroke="#c8503f"
        strokeWidth="7"
      />
      <path d="M118 555h102v12H118Z" opacity=".08" />
    </svg>
  );
}

const SHOPPING = ["milk", "eggs", "ice"];

/** What was already on its door: a photo, a pizza magnet and a shopping list. */
export function OnItsDoor({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 400 150" aria-hidden="true">
      <g transform="translate(74 76) rotate(-5)">
        <path d="M-58-50H58V50H-58Z" fill="#fbf7ee" />
        <path d="M-50-42H50V26H-50Z" fill="#7fb7d6" />
        <path d="M-50 4Q-20-14 6 4T50-2V26H-50Z" fill="#4f8a5b" />
        <circle cx="-22" cy="-6" r="7" fill="#f0c9a4" />
        <circle cy="-9" r="7" fill="#8a5a3c" />
        <circle cx="22" cy="-6" r="7" fill="#d9a273" />
        <path
          d="M-33 26V12q0-9 11-9t11 9v14ZM-11 26V9q0-9 11-9t11 9v17ZM11 26V12q0-9 11-9t11 9v14Z"
          fill="#6a56c0"
        />
        <circle cy="-50" r="9" fill="#c0392b" />
      </g>
      <g transform="translate(196 62)">
        <path d="M0-34 34 34Q0 46-34 34Z" fill="#f2c14e" />
        <path d="M-34 34Q0 46 34 34l3 8Q0 56-37 42Z" fill="#c07a3a" />
        <g fill="#b5382a">
          <circle cx="-4" cy="6" r="6.5" />
          <circle cx="12" cy="24" r="6.5" />
          <circle cx="-16" cy="26" r="6" />
        </g>
      </g>
      <g transform="translate(306 74) rotate(4)">
        <path d="M-46-46H46V46H-46Z" fill="#ffe08a" />
        <g fill="#3b2900" fontSize="19" fontWeight="600">
          {SHOPPING.map((thing, i) => (
            <text key={thing} x="-32" y={-14 + i * 24}>
              {thing}
            </text>
          ))}
        </g>
        <circle cy="-46" r="9" fill="#2f6fae" />
      </g>
    </svg>
  );
}
