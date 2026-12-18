/**
 * The house of rooms (Cutover 4.1, #6559): who lives where, worked out once
 * for both apps, so web and the phone draw the same house from the same
 * chapter and can't drift.
 *
 * The rules are the boards' (`spec/ui/reference/onboarding/`: `L-House2`,
 * `M-Found`, `N-InviteStates`, `N-PhoneStates`, `N-WebDesktop`, `O-Paths`)
 * and the Onboarding rulings in `spec/ui/reference/MANIFEST.md`:
 *
 * - One floor per class, the oldest at the top, the newest on the ground
 *   floor by the door. A class with no one active in it has no floor, so the
 *   oldest *active* classes are what a house keeps.
 * - Alumni move out of the house (2026-11-30, 7:06 PM); they are never drawn.
 * - A member with no class sits on an unlabelled floor just above the ground
 *   floor rather than disappearing. People invited but not joined yet are dark
 *   rooms there too: an invite carries no class today.
 * - Your room is on your class's floor, by the door, in the chapter's colour.
 * - Every count is a count of the rows given, never a drawn number.
 *
 * Geometry comes in as `HouseGeometry`, which each app passes from the
 * `house` tokens (`@repo/theme/tokens`), so this module holds no value of the
 * look. Everything it answers is in the house's own units, at the size the
 * boards draw it; each app scales the drawing as one piece to fit.
 */

/** One of the chapter's classes, oldest first, as `GET /v1/house` lists them. */
export type HouseClass = { id: string; name: string };

/**
 * One room of the house with the names taken off, as the API sends it to
 * someone outside the chapter (`InviteHouseRoomDto`): the invite card's, the
 * bid page's, and the bid email's picture.
 */
export type AnonymousHouseRoom = {
  id: string;
  initials: string;
  avatar_url: string | null;
  pledge_class_id: string | null;
  joined_at: string;
};

/** The house with the names taken off (`InviteHouseDto`). */
export type AnonymousHouse = {
  classes: HouseClass[];
  members: AnonymousHouseRoom[];
  invited_pending: number;
};

/** A member who lives in the house. */
export type HouseResident = {
  /** The membership's id. */
  id: string;
  /** Whose face: the source of the initials when there is no photo. */
  name: string | null;
  /** The photo's address, or null for initials. */
  photo: string | null;
  /** Their class, or null: they sit on the unlabelled floor. */
  classId: string | null;
  /** When they joined the chapter (ISO 8601), for the new faces after time away. */
  joinedAt: string;
  /** The account behind the membership, for a stable face tint. */
  userId?: string | null;
  /** Alumni move out: a resident marked so is never drawn. */
  alumni?: boolean;
  /**
   * A room kept on its class's floor for someone who hasn't answered yet (a
   * bid still out, Cutover 4.3 #6561): both apps draw it dashed and empty,
   * with no face.
   */
  waiting?: boolean;
};

/**
 * What the house says, as one value both apps draw:
 *
 * - `blueprint`: the founder's empty outline, before anyone moves in.
 * - `building`: the rooms' lights coming on one by one.
 * - `lit`: the house at rest.
 * - `arriving`: your room arriving, with a ring and a ripple.
 * - `greyed`: an expired invite: the lights go grey, your room loses its colour.
 * - `outline`: the gold outline, Frapp speaking before it knows who you are.
 * - `newFaces`: back after time away, the members who joined since ringed.
 * - `lightsOn`: Frapp's own house on the sign-in screen, before it knows who
 *   you are: the empty house with gold edges, its lights coming on one by one
 *   from the door (Paul, 2026-12-18: the first screen should feel special).
 */
export type HouseState =
  | "blueprint"
  | "building"
  | "lit"
  | "arriving"
  | "greyed"
  | "outline"
  | "newFaces"
  | "lightsOn";

export const HOUSE_STATES: readonly HouseState[] = [
  "blueprint",
  "building",
  "lit",
  "arriving",
  "greyed",
  "outline",
  "newFaces",
  "lightsOn",
];

/** Whether a state draws the house as lines only, with nobody in it. */
export function houseIsOutline(state: HouseState): boolean {
  return state === "blueprint" || state === "outline";
}

/**
 * Whether the house is drawn before anyone is known: the outlines and
 * `lightsOn`. Such a house is the empty one (`blueprintHouseInput`), with no
 * faces, no mark in the gable and no floor names.
 */
export function houseIsEmpty(state: HouseState): boolean {
  return houseIsOutline(state) || state === "lightsOn";
}

/**
 * The least height an onboarding frame draws its house at, in points (the
 * phone) or CSS pixels (the web). Below it the house is too small to read as
 * one, so it steps aside and leaves its space to the words and the buttons.
 */
export const HOUSE_SMALLEST = 96;

/**
 * How wide the house is drawn. An empty house has no floor names, so it
 * stops at the roof's right eave; measuring it with the names' column would
 * leave a blank strip on its right and stand it off centre.
 */
export function houseDrawnWidth(layout: HouseLayout, state: HouseState): number {
  return houseIsEmpty(state) ? layout.roof.right : layout.width;
}

/**
 * Who the house is shown to. A member has a room (`memberId`); someone
 * holding an invite has a seat kept for them on a floor (`seatClassId`, null
 * for the unlabelled floor), drawn as an empty room until they move in.
 */
export type HouseViewer =
  { memberId: string } | { seatClassId: string | null } | null;

/** The `house` tokens this module reads. */
export type HouseGeometry = {
  room: number;
  roomGap: number;
  bodyPad: number;
  floorWidthMin: number;
  roofHeight: number;
  roofOverhang: number;
  chimneyWidth: number;
  chimneyHeight: number;
  gable: number;
  labelGap: number;
  labelWidth: number;
};

/**
 * The most rooms one floor holds side by side. A class larger than this takes
 * a second row on its floor rather than making the house too wide to read.
 */
export const HOUSE_FLOOR_ROOMS_MAX = 12;

/** The door takes this many room widths on the ground floor. */
export const HOUSE_DOOR_ROOMS = 2;

export type HouseRoomKind =
  /** A member who is home: their face, or their initials. */
  | "lit"
  /** Someone not on Frapp yet: invited, not joined; or an empty blueprint room. */
  | "dark"
  /** Your room. Empty until you move in (`resident` null). */
  | "mine";

export type HouseRoom = {
  key: string;
  kind: HouseRoomKind;
  resident: HouseResident | null;
  /** Its top-left corner, in the house's units from the drawing's top-left. */
  x: number;
  y: number;
  /** Joined since the viewer last looked: ringed in `newFaces`. */
  ringed: boolean;
  /** Its place in the order the lights come on, from 0. */
  order: number;
};

export type HouseFloor = {
  key: string;
  /** The class's name, or null for the unlabelled floor. */
  label: string | null;
  /** Where its label sits: the middle of its first row. */
  labelY: number;
  /** The newest floor, by the door. */
  ground: boolean;
  rooms: HouseRoom[];
};

export type HouseBox = { x: number; y: number; width: number; height: number };

export type HouseLayout = {
  floors: HouseFloor[];
  /** Every room, top floor first, for a renderer that draws them in one pass. */
  rooms: HouseRoom[];
  /** The whole drawing: roof, body and the floor names beside it. */
  width: number;
  height: number;
  body: HouseBox;
  /** The roof's three corners: left eave, ridge, right eave. */
  roof: {
    left: number;
    ridgeX: number;
    right: number;
    top: number;
    eave: number;
  };
  /** The chimney's outline, as points (x, y) clockwise from its lower left. */
  chimney: readonly (readonly [number, number])[];
  gable: HouseBox;
  door: HouseBox;
  /** Where the floor names start. */
  labelX: number;
  /** Members drawn (you included once you live here). */
  home: number;
  /** Everyone the house has a room for: home plus those not on Frapp yet. */
  total: number;
};

export type HouseInput = {
  /** The chapter's classes, oldest first. */
  classes: readonly HouseClass[];
  residents: readonly HouseResident[];
  /** People invited and not joined yet: one dark room each. */
  invitedPending: number;
  viewer: HouseViewer;
  /** When the viewer last looked at the house (ISO 8601), or null: nobody is new. */
  seenAt?: string | null;
};

type Slot = {
  key: string;
  kind: HouseRoomKind;
  resident: HouseResident | null;
  ringed: boolean;
};

type PlannedFloor = { key: string; label: string | null; slots: Slot[] };

const UNLABELLED_FLOOR = "unlabelled";

function isNew(resident: HouseResident, seenAt: string | null | undefined) {
  if (!seenAt) return false;
  const joined = Date.parse(resident.joinedAt);
  const seen = Date.parse(seenAt);
  return Number.isFinite(joined) && Number.isFinite(seen) && joined > seen;
}

/** A small stable hash, so the lights come on in a scattered order that never changes. */
function scatter(key: string): number {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * The floors in the order they stand, top first, each with its rooms in
 * order. Your room goes first on its floor, so it lands by the door.
 */
function planFloors(input: HouseInput): PlannedFloor[] {
  const classIds = new Set(input.classes.map((klass) => klass.id));
  const viewerMemberId =
    input.viewer && "memberId" in input.viewer ? input.viewer.memberId : null;
  const seatClassId =
    input.viewer && "seatClassId" in input.viewer
      ? input.viewer.seatClassId !== null &&
        classIds.has(input.viewer.seatClassId)
        ? input.viewer.seatClassId
        : null
      : undefined;

  const byFloor = new Map<string, Slot[]>();
  const add = (floorKey: string, slot: Slot, first = false) => {
    const slots = byFloor.get(floorKey) ?? [];
    if (first) slots.unshift(slot);
    else slots.push(slot);
    byFloor.set(floorKey, slots);
  };

  for (const resident of input.residents) {
    if (resident.alumni) continue;
    const floorKey =
      resident.classId !== null && classIds.has(resident.classId)
        ? resident.classId
        : UNLABELLED_FLOOR;
    const mine = resident.id === viewerMemberId;
    add(
      floorKey,
      {
        key: `member:${resident.id}`,
        kind: mine ? "mine" : "lit",
        resident,
        ringed: !mine && isNew(resident, input.seenAt),
      },
      mine,
    );
  }
  const pending = Math.max(0, Math.floor(input.invitedPending));
  for (let index = 0; index < pending; index += 1) {
    add(UNLABELLED_FLOOR, {
      key: `invite:${index}`,
      kind: "dark",
      resident: null,
      ringed: false,
    });
  }
  if (seatClassId !== undefined) {
    add(
      seatClassId ?? UNLABELLED_FLOOR,
      { key: "seat", kind: "mine", resident: null, ringed: false },
      true,
    );
  }

  const classFloors: PlannedFloor[] = input.classes
    .filter((klass) => (byFloor.get(klass.id)?.length ?? 0) > 0)
    .map((klass) => ({
      key: `class:${klass.id}`,
      label: klass.name,
      slots: byFloor.get(klass.id) ?? [],
    }));
  const unlabelled = byFloor.get(UNLABELLED_FLOOR);
  if (!unlabelled?.length) return classFloors;
  const floor = { key: UNLABELLED_FLOOR, label: null, slots: unlabelled };
  // Just above the ground floor; the ground floor itself when it is the only one.
  if (classFloors.length === 0) return [floor];
  return [
    ...classFloors.slice(0, -1),
    floor,
    classFloors[classFloors.length - 1]!,
  ];
}

/**
 * An empty house for the blueprint and the gold outline when there is no
 * chapter to draw yet: `floors` floors of `rooms` dark rooms.
 */
export function blueprintHouseInput(floors = 4, rooms = 6): HouseInput {
  return {
    classes: Array.from({ length: floors }, (_, index) => ({
      id: `blueprint-${index}`,
      name: "",
    })),
    residents: Array.from({ length: floors * rooms }, (_, index) => ({
      id: `blueprint-${index}`,
      name: null,
      photo: null,
      classId: `blueprint-${Math.floor(index / rooms)}`,
      joinedAt: "",
    })),
    invitedPending: 0,
    viewer: null,
  };
}

/** The house, laid out: see the module's comment for the rules. */
export function layoutHouse(
  input: HouseInput,
  geometry: HouseGeometry,
): HouseLayout {
  const planned = planFloors(input);
  const step = geometry.room + geometry.roomGap;
  const ground = planned.length - 1;

  // As wide as the fullest floor (the ground floor's door counts as rooms),
  // at least `floorWidthMin`, at most HOUSE_FLOOR_ROOMS_MAX.
  // The unlabelled floor wraps to the classes' width rather than setting it:
  // a chapter with many invites out keeps the shape of its classes.
  const widest = planned.reduce(
    (most, floor, index) =>
      floor.key === UNLABELLED_FLOOR && planned.length > 1
        ? most
        : Math.max(
            most,
            floor.slots.length + (index === ground ? HOUSE_DOOR_ROOMS : 0),
          ),
    0,
  );
  const columns = Math.min(
    HOUSE_FLOOR_ROOMS_MAX,
    Math.max(geometry.floorWidthMin, HOUSE_DOOR_ROOMS + 1, widest),
  );
  const doorColumn = Math.floor((columns - HOUSE_DOOR_ROOMS) / 2);
  const doorColumns = new Set(
    Array.from({ length: HOUSE_DOOR_ROOMS }, (_, index) => doorColumn + index),
  );
  // Seats on a row, nearest the door first: your room is the first slot.
  const nearDoor = (cols: number[]) =>
    [...cols].sort(
      (a, b) =>
        Math.abs(a - (doorColumn + HOUSE_DOOR_ROOMS)) -
          Math.abs(b - (doorColumn + HOUSE_DOOR_ROOMS)) || a - b,
    );
  const allColumns = Array.from({ length: columns }, (_, index) => index);
  const groundColumns = allColumns.filter((column) => !doorColumns.has(column));

  const roofTop = 0;
  const bodyX = geometry.roofOverhang;
  const bodyY = geometry.roofHeight;
  const rooms: HouseRoom[] = [];
  const floors: HouseFloor[] = [];
  let row = 0;

  planned.forEach((floor, floorIndex) => {
    const isGround = floorIndex === ground;
    const perRow = isGround ? groundColumns.length : columns;
    const rows = Math.max(1, Math.ceil(floor.slots.length / perRow));
    const firstRow = row;
    const floorRooms: HouseRoom[] = [];
    for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
      const lastRow = rowIndex === rows - 1;
      const doorRow = isGround && lastRow;
      const usable = doorRow ? groundColumns : allColumns;
      // The ground floor fills from its door row up, so your room stays by the door.
      const slice = isGround ? rows - 1 - rowIndex : rowIndex;
      const slots = floor.slots.slice(slice * perRow, slice * perRow + perRow);
      const hasMine = slots[0]?.kind === "mine";
      const order = doorRow || hasMine ? nearDoor(usable) : usable;
      const columnsUsed = hasMine
        ? [
            order[0]!,
            ...usable
              .filter((column) => column !== order[0])
              .slice(0, slots.length - 1),
          ]
        : order.slice(0, slots.length).sort((a, b) => a - b);
      slots.forEach((slot, index) => {
        const column = columnsUsed[index]!;
        floorRooms.push({
          key: slot.key,
          kind: slot.kind,
          resident: slot.resident,
          ringed: slot.ringed,
          order: 0,
          x: bodyX + geometry.bodyPad + column * step,
          y: bodyY + geometry.bodyPad + (row + rowIndex) * step,
        });
      });
    }
    row += rows;
    floors.push({
      key: floor.key,
      label: floor.label,
      labelY:
        bodyY +
        geometry.bodyPad +
        (isGround ? firstRow + rows - 1 : firstRow) * step +
        geometry.room / 2,
      ground: isGround,
      rooms: floorRooms,
    });
    rooms.push(...floorRooms);
  });

  const rowsDrawn = Math.max(1, row);
  const bodyWidth = geometry.bodyPad * 2 + columns * step - geometry.roomGap;
  const bodyHeight = geometry.bodyPad * 2 + rowsDrawn * step - geometry.roomGap;
  const roofLeft = 0;
  const roofRight = bodyWidth + geometry.roofOverhang * 2;
  const ridgeX = roofRight / 2;
  const eave = geometry.roofHeight;
  const slopeY = (x: number) =>
    roofTop + (eave - roofTop) * (Math.abs(x - ridgeX) / (ridgeX - roofLeft));
  const chimneyX = ridgeX + (roofRight - ridgeX) * 0.35;
  const chimneyTop = slopeY(chimneyX) - geometry.chimneyHeight / 2;
  const chimney = [
    [chimneyX, slopeY(chimneyX)],
    [chimneyX, chimneyTop],
    [chimneyX + geometry.chimneyWidth, chimneyTop],
    [
      chimneyX + geometry.chimneyWidth,
      slopeY(chimneyX + geometry.chimneyWidth),
    ],
  ] as const;

  const groundRowY = bodyY + geometry.bodyPad + (rowsDrawn - 1) * step;
  const doorTop = groundRowY - geometry.roomGap * 2;
  const door = {
    x: bodyX + geometry.bodyPad + doorColumn * step,
    y: doorTop,
    width: HOUSE_DOOR_ROOMS * step - geometry.roomGap,
    height: bodyY + bodyHeight - doorTop,
  };
  const gable = {
    x: ridgeX - geometry.gable / 2,
    y: eave - geometry.gable - geometry.bodyPad,
    width: geometry.gable,
    height: geometry.gable,
  };

  // The lights come on in a scattered order that is the same every time.
  [...rooms]
    .sort(
      (a, b) => scatter(a.key) - scatter(b.key) || a.key.localeCompare(b.key),
    )
    .forEach((room, index) => {
      room.order = index;
    });

  const labelX = bodyX + bodyWidth + geometry.labelGap;
  const home = rooms.filter(
    (room) =>
      room.kind === "lit" || (room.kind === "mine" && room.resident !== null),
  ).length;
  return {
    floors,
    rooms,
    width: Math.max(roofRight, labelX + geometry.labelWidth),
    height: bodyY + bodyHeight,
    body: { x: bodyX, y: bodyY, width: bodyWidth, height: bodyHeight },
    roof: { left: roofLeft, ridgeX, right: roofRight, top: roofTop, eave },
    chimney,
    gable,
    door,
    labelX,
    home,
    total: rooms.length,
  };
}

/**
 * The wait before a room's light comes on while the house is `building`, in
 * ms: its place in the order times the stagger.
 */
export function houseRoomDelay(
  room: Pick<HouseRoom, "order">,
  stagger: number,
): number {
  return room.order * stagger;
}

/** How long the whole house takes to light, in ms, so a caller knows when it is at rest. */
export function houseBuildDuration(
  layout: Pick<HouseLayout, "rooms">,
  timing: { stagger: number; flicker: number },
): number {
  return Math.max(0, layout.rooms.length - 1) * timing.stagger + timing.flicker;
}

/**
 * How many rooms away a room is from your room, for the one wave that runs out
 * from it when you arrive. Read from the layout, never measured on screen, so
 * the two apps time the wave alike.
 */
export function houseReach(
  room: Pick<HouseRoom, "x" | "y">,
  from: Pick<HouseRoom, "x" | "y">,
  step: number,
): number {
  if (step <= 0) return 0;
  return Math.round(Math.hypot(room.x - from.x, room.y - from.y) / step);
}

/** The farthest any room is from yours, so a caller knows when the wave has passed. */
export function houseFarthestReach(
  layout: Pick<HouseLayout, "rooms">,
  step: number,
): number {
  const mine = layout.rooms.find((room) => room.kind === "mine");
  if (!mine) return 0;
  return layout.rooms.reduce(
    (most, room) => Math.max(most, houseReach(room, mine, step)),
    0,
  );
}

/**
 * A room from the card's house. The card sends initials, not names, so the
 * resident's `name` is the initials spaced out, which the face draws back
 * as the same letters (`faceInitials`: the first letter of each word).
 */
export function inviteResidentOf(room: AnonymousHouseRoom): HouseResident {
  return {
    id: room.id,
    name: room.initials ? Array.from(room.initials).join(" ") : null,
    photo: room.avatar_url,
    classId: room.pledge_class_id,
    joinedAt: room.joined_at,
  };
}
