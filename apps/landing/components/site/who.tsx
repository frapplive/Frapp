/*
 * The made-up members the scenes show. The repo is public, so every name here
 * is invented; none is a real member.
 */
export type Person = {
  initials: string;
  name: string;
  /** Avatar fill and letter colour, as the app's face pairs draw them. */
  bg: string;
  fg: string;
};

export const PEOPLE = {
  elias: { initials: "EB", name: "Elias Brandt", bg: "rgba(242,153,74,0.18)", fg: "#f2994a" },
  tess: { initials: "TV", name: "Tess Vaughn", bg: "rgba(92,200,240,0.18)", fg: "#5cc8f0" },
  maya: { initials: "MK", name: "Maya Kim", bg: "rgba(244,127,164,0.18)", fg: "#f47fa4" },
  miles: { initials: "MG", name: "Miles Guerrero", bg: "rgba(61,214,196,0.2)", fg: "#3dd6c4" },
  jordan: { initials: "JE", name: "Jordan Ellis", bg: "rgba(75,194,98,0.18)", fg: "#7fdc97" },
  dev: { initials: "DO", name: "Dev Okafor", bg: "#1f3326", fg: "#7fdc97" },
} as const satisfies Record<string, Person>;

export function Who({
  person,
  className = "who",
  style,
}: {
  person: Person;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      className={className}
      style={{ background: person.bg, color: person.fg, ...style }}
      aria-hidden="true"
    >
      {person.initials}
    </span>
  );
}
