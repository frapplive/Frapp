/** How far down a back wall drawn 2600 wide and 520 tall its floor starts. */
export const FLOOR = 446;
const MIDDLE = 1300;
const GAPS = Array.from({ length: 22 }, (_, i) => 20 + i * 118);

/** The wooden floor in front of such a wall. Its boards spread out towards you. */
export function Floorboards() {
  return (
    <>
      <path d={`M0 ${FLOOR}h2600v74H0Z`} fill="#4a2c33" />
      <path d={`M0 ${FLOOR}h2600v8H0Z`} fill="#6d4648" />
      <path
        d={GAPS.map(
          (x) => `M${x} ${FLOOR + 8}l${Math.round((x - MIDDLE) * 0.12)} 66`,
        ).join("")}
        stroke="#38202a"
        strokeWidth="2.5"
      />
    </>
  );
}
