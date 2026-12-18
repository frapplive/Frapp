import { directoryRowFixture } from "./directory-fixtures";
import type { DirectoryRow } from "./use-directory";

/**
 * For specs only: a chapter at the size 3D7's scale check names (#7439):
 * 47 actives, 212 alumni and 64 roles, with long names, offices, cities and
 * employers, and one active who holds 14 roles. `use-directory.hook.spec`
 * runs the real Directory read over it; web's and the phone's specs draw its
 * rows and that member's page. No product code reads it.
 */
export const DIRECTORY_SCALE = {
  actives: 47,
  alumni: 212,
  roles: 64,
  /** The roles the busiest active holds, Actives among them. */
  heldByOne: 14,
} as const;

const FIRST = [
  "Maximilian",
  "Christopher",
  "Bartholomew",
  "Alexandria",
  "Jean-Baptiste",
  "Oluwaseun",
  "Wilhelmina",
  "Konstantinos",
];
const LAST = [
  "Fitzgerald-Worthington",
  "Vanderhoeven",
  "Montgomery-Castellanos",
  "Abernathy",
  "Papadopoulos",
  "Okonkwo-Richardson",
  "Szczepański",
  "de la Fuente",
];

/** A long, distinct name for the `index`th member. */
export function scaleName(index: number): string {
  const first = FIRST[index % FIRST.length]!;
  const last = LAST[Math.floor(index / FIRST.length) % LAST.length]!;
  return `${first} ${last} ${index + 1}`;
}

const OFFICES = [
  "Vice President of Philanthropy and Community Service",
  "Director of Alumni Relations and Chapter Advancement",
  "Recruitment and New Member Education Chair",
  "Risk Management and Standards Board Representative",
];

const TIERS = ["t1", "t2", "t3", "t4"] as const;

/** The chapter's tiers: one per office family, in order. */
export function scaleTiers() {
  return TIERS.map((id, index) => ({
    id,
    name: `Tier ${index + 1}`,
    position: index + 1,
  }));
}

/**
 * 64 roles: Everyone, Actives, Alumni and the President, then 60 offices
 * spread across four tiers, each named long.
 */
export function scaleRoles() {
  const system = [
    { id: "everyone", name: "Everyone", key: "EVERYONE", tier: null },
    { id: "actives", name: "Actives", key: "MEMBER", tier: null },
    { id: "alumni", name: "Alumni", key: "ALUMNI", tier: null },
    { id: "pres", name: "President", key: "PRESIDENT", tier: "t1" },
  ].map((role, index) => ({
    id: role.id,
    name: role.name,
    permissions: role.key === "PRESIDENT" ? ["*"] : [],
    is_system: true,
    system_key: role.key,
    display_order: index,
    tier_id: role.tier,
  }));
  const offices = Array.from(
    { length: DIRECTORY_SCALE.roles - system.length },
    (_, index) => ({
      id: `office-${index + 1}`,
      name: `${OFFICES[index % OFFICES.length]} ${index + 1}`,
      permissions: [],
      is_system: false,
      system_key: null,
      display_order: index + 1,
      tier_id: TIERS[index % TIERS.length]!,
    }),
  );
  return [...system, ...offices];
}

/**
 * The chapter's members, as `GET /v1/members` answers: the actives first
 * (the first holds 14 roles, the next 16 one office each), then the alumni,
 * each with a long city and employer.
 */
export function scaleMembers() {
  const actives = Array.from({ length: DIRECTORY_SCALE.actives }, (_, i) => {
    const offices =
      i === 0
        ? [
            "pres",
            ...Array.from(
              { length: DIRECTORY_SCALE.heldByOne - 2 },
              (_, n) => `office-${n + 1}`,
            ),
          ]
        : i <= 16
          ? [`office-${i + 20}`]
          : [];
    return {
      id: `m-a${i + 1}`,
      user_id: `a${i + 1}`,
      display_name: scaleName(i),
      role_ids: ["everyone", "actives", ...offices],
      is_alumni: false,
      has_completed_onboarding: true,
      pledge_class_id: null,
      graduation_year: 2027 + (i % 3),
    };
  });
  const alumni = Array.from({ length: DIRECTORY_SCALE.alumni }, (_, i) => ({
    id: `m-l${i + 1}`,
    user_id: `l${i + 1}`,
    display_name: scaleName(DIRECTORY_SCALE.actives + i),
    role_ids: ["everyone", "alumni"],
    is_alumni: true,
    has_completed_onboarding: true,
    pledge_class_id: null,
    graduation_year: 1990 + (i % 35),
    current_city: "San Francisco Bay Area, California, United States",
    current_company: "Halden, Whitcombe & Okafor Strategic Advisory Partners",
  }));
  return [...actives, ...alumni];
}

/**
 * The Directory's rows at that size, for the specs that stand in
 * `useDirectory` (`directoryFixture`): each with a long name and a long
 * line under it, Actives' or Alumni's.
 */
export function scaleRows(list: "actives" | "alumni"): DirectoryRow[] {
  const count =
    list === "actives" ? DIRECTORY_SCALE.actives : DIRECTORY_SCALE.alumni;
  const offset = list === "actives" ? 0 : DIRECTORY_SCALE.actives;
  return Array.from({ length: count }, (_, i) =>
    directoryRowFixture(
      `${list === "actives" ? "a" : "l"}${i + 1}`,
      scaleName(offset + i),
      list === "actives"
        ? {
            line: `${OFFICES[i % OFFICES.length]} · Fall 2024`,
            columns: {
              office: OFFICES[i % OFFICES.length]!,
              className: "Fall 2024",
              year: 2027,
            },
          }
        : {
            member: {
              id: `m-l${i + 1}`,
              user_id: `l${i + 1}`,
              is_alumni: true,
            } as DirectoryRow["member"],
            line: `Class of ${1990 + (i % 35)} · San Francisco Bay Area, California`,
            columns: { office: null, className: null, year: 1990 + (i % 35) },
          },
    ),
  );
}
