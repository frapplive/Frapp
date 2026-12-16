import type { HouseInput, HouseResident } from "@repo/validation/house-layout";

/**
 * The boards' made-up chapter for the house of rooms (#6559): Northfield, at
 * State University. The galleries on both apps draw these, so the two show
 * the same houses. Every person here is invented; no real chapter's data.
 */

const FIRST = [
  "Owen",
  "Wes",
  "Sam",
  "Ben",
  "Reid",
  "Asa",
  "Eli",
  "Gus",
  "Theo",
  "Nate",
  "Cal",
  "Jude",
  "Milo",
  "Abe",
  "Rhys",
  "Finn",
  "Luca",
  "Ty",
  "Hank",
  "Ezra",
  "Dex",
  "Rory",
  "Kit",
  "Lev",
  "Ned",
  "Bo",
  "Ike",
  "Cy",
  "Jem",
  "Ari",
  "Tobi",
  "Remy",
  "Zed",
  "Gil",
  "Hal",
  "Lou",
  "Moe",
  "Pax",
  "Quin",
  "Vic",
  "Wynn",
  "Yale",
  "Zane",
  "Arlo",
  "Bram",
  "Cole",
] as const;

const LAST = [
  "Nash",
  "Ames",
  "Ortiz",
  "Lowe",
  "Brandt",
  "Gale",
  "Wade",
  "Rusk",
  "Vale",
  "Hart",
  "Dunn",
  "Moss",
  "Price",
  "Stone",
  "Webb",
  "Cross",
  "Banks",
  "Lane",
  "Frost",
  "Reyes",
] as const;

export const NORTHFIELD_CLASSES = [
  { id: "fall-2023", name: "Fall 2023" },
  { id: "spring-2024", name: "Spring 2024" },
  { id: "fall-2024", name: "Fall 2024" },
  { id: "spring-2025", name: "Spring 2025" },
  { id: "fall-2025", name: "Fall 2025" },
  { id: "spring-2026", name: "Spring 2026" },
  { id: "fall-2026", name: "Fall 2026" },
] as const;

/** Jordan, the new member the boards follow: Fall 2026, joined November 30. */
export const NORTHFIELD_VIEWER_ID = "northfield-jordan";

function person(
  index: number,
  classId: string | null,
  joinedAt: string,
): HouseResident {
  const first = FIRST[index % FIRST.length]!;
  const last = LAST[(index * 7) % LAST.length]!;
  return {
    id: `northfield-${index}`,
    userId: `northfield-user-${index}`,
    name: `${first} ${last}`,
    photo: null,
    classId,
    joinedAt,
  };
}

/**
 * Northfield as the boards draw it: seven classes, 30 home (Jordan among
 * them), and 17 invited and not on Frapp yet, which makes 47 rooms.
 * `rooms` changes how many people there are, for the frame budget's 47 and a
 * chapter that outgrows a floor.
 */
export function northfieldHouse(
  options: {
    classes?: number;
    home?: number;
    invited?: number;
    viewer?: HouseInput["viewer"];
    classless?: number;
  } = {},
): HouseInput {
  const classCount = options.classes ?? NORTHFIELD_CLASSES.length;
  const classes =
    classCount <= NORTHFIELD_CLASSES.length
      ? NORTHFIELD_CLASSES.slice(NORTHFIELD_CLASSES.length - classCount)
      : Array.from({ length: classCount }, (_, index) => ({
          id: `class-${index}`,
          name: `${index % 2 === 0 ? "Fall" : "Spring"} ${2018 + Math.floor(index / 2)}`,
        }));
  const home = options.home ?? 29;
  const classless = options.classless ?? 0;
  const residents: HouseResident[] = Array.from({ length: home }, (_, index) =>
    person(
      index,
      classes[index % classes.length]!.id,
      // Four joined after Jordan last looked (see NORTHFIELD_SEEN_AT).
      index % 7 === 3 ? "2026-11-20T00:00:00.000Z" : "2026-02-01T00:00:00.000Z",
    ),
  );
  for (let index = 0; index < classless; index += 1) {
    residents.push(person(home + index, null, "2026-02-01T00:00:00.000Z"));
  }
  const newest = classes[classes.length - 1]!;
  const viewer =
    options.viewer === undefined
      ? { memberId: NORTHFIELD_VIEWER_ID }
      : options.viewer;
  // Jordan lives here once they have moved in; before that they hold a seat.
  if (viewer && "memberId" in viewer)
    residents.push({
      id: NORTHFIELD_VIEWER_ID,
      userId: "northfield-user-jordan",
      name: "Jordan Reyes",
      photo: null,
      classId: newest.id,
      joinedAt: "2026-11-30T00:00:00.000Z",
    });
  return {
    classes,
    residents,
    invitedPending: options.invited ?? 17,
    viewer,
    seenAt: NORTHFIELD_SEEN_AT,
  };
}

/** When Jordan last looked: 41 days before the boards' "Welcome back". */
export const NORTHFIELD_SEEN_AT = "2026-10-20T00:00:00.000Z";
