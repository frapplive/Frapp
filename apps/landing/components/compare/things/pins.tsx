const PINS = [
  { place: "translate(-31 4) scale(1.4) rotate(-24)", fill: "#d9534a" },
  { place: "translate(5 -20) scale(1.4) rotate(12)", fill: "#e0a63a" },
  { place: "translate(33 14) scale(1.4) rotate(34)", fill: "#4f8fd0" },
];

/** Three push pins. */
export function Pins() {
  return PINS.map(({ place, fill }) => (
    <g key={fill} transform={place}>
      <path d="M-1.5 6 0 26 1.5 6Z" fill="#cfd3dc" />
      <path
        d="M-12 7q12-7 24 0-3 5-12 5t-12-5Z"
        fill={`color-mix(in srgb, ${fill}, #000 20%)`}
      />
      <path d="M-6-12H6L8 6H-8Z" fill={fill} />
      <ellipse
        cy="-13"
        rx="10"
        ry="5"
        fill={`color-mix(in srgb, ${fill}, #fff 25%)`}
      />
    </g>
  ));
}

export function PinsShadow() {
  return PINS.map(({ place, fill }) => (
    <path
      key={fill}
      d="M-10-13q10-8 20 0L8 6 12 7q-4 5-10 5L0 26-2 12Q-9 12-12 7L-8 6Z"
      transform={place}
    />
  ));
}
