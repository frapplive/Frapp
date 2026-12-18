import { describe, expect, it } from "vitest";
import {
  blueprintHouseInput,
  houseBuildDuration,
  houseDrawnWidth,
  houseIsEmpty,
  houseIsOutline,
  HOUSE_FLOOR_ROOMS_MAX,
  layoutHouse,
  type HouseGeometry,
  type HouseInput,
  type HouseResident,
} from "./house-layout";

/** The `house` tokens' geometry, as `@repo/theme/tokens` writes it. */
const GEOMETRY: HouseGeometry = {
  room: 32,
  roomGap: 5,
  bodyPad: 12,
  floorWidthMin: 5,
  roofHeight: 84,
  roofOverhang: 14,
  chimneyWidth: 20,
  chimneyHeight: 34,
  gable: 40,
  labelGap: 10,
  labelWidth: 80,
};

const classes = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `c${index}`,
    name: `Class ${index}`,
  }));

let next = 0;
function member(
  classId: string | null,
  extra: Partial<HouseResident> = {},
): HouseResident {
  next += 1;
  return {
    id: `m${next}`,
    name: `Member ${next}`,
    photo: null,
    classId,
    joinedAt: "2026-09-01T00:00:00.000Z",
    ...extra,
  };
}

function house(
  input: Partial<HouseInput> & Pick<HouseInput, "classes" | "residents">,
) {
  return layoutHouse({ invitedPending: 0, viewer: null, ...input }, GEOMETRY);
}

/** Members spread over the classes: `perClass` in each. */
function chapter(classCount: number, perClass: number) {
  const list = classes(classCount);
  return {
    classes: list,
    residents: list.flatMap((klass) =>
      Array.from({ length: perClass }, () => member(klass.id)),
    ),
  };
}

describe("layoutHouse", () => {
  it("stacks the oldest class at the top and the newest on the ground floor", () => {
    const { floors } = house(chapter(3, 4));
    expect(floors.map((floor) => floor.label)).toEqual([
      "Class 0",
      "Class 1",
      "Class 2",
    ]);
    expect(floors.map((floor) => floor.ground)).toEqual([false, false, true]);
    expect(floors[0]!.labelY).toBeLessThan(floors[2]!.labelY);
    const [top, , ground] = floors;
    expect(Math.max(...top!.rooms.map((room) => room.y))).toBeLessThan(
      Math.min(...ground!.rooms.map((room) => room.y)),
    );
  });

  it("never draws alumni, and drops a class with no one active in it", () => {
    const list = classes(3);
    const layout = house({
      classes: list,
      residents: [
        member("c0", { alumni: true }),
        member("c1"),
        member("c2"),
        member("c2", { alumni: true }),
      ],
    });
    expect(layout.floors.map((floor) => floor.label)).toEqual([
      "Class 1",
      "Class 2",
    ]);
    expect(layout.home).toBe(2);
  });

  it("puts a member with no class on an unlabelled floor just above the ground floor", () => {
    const list = classes(2);
    const stray = member(null);
    const unknownClass = member("gone");
    const layout = house({
      classes: list,
      residents: [member("c0"), member("c1"), stray, unknownClass],
    });
    expect(layout.floors.map((floor) => floor.label)).toEqual([
      "Class 0",
      null,
      "Class 1",
    ]);
    const unlabelled = layout.floors[1]!;
    expect(unlabelled.rooms.map((room) => room.resident?.id)).toEqual([
      stray.id,
      unknownClass.id,
    ]);
    expect(layout.home).toBe(4);
  });

  it("makes the unlabelled floor the ground floor when the chapter has no classes", () => {
    const layout = house({
      classes: [],
      residents: [member(null), member(null)],
    });
    expect(layout.floors).toHaveLength(1);
    expect(layout.floors[0]).toMatchObject({ label: null, ground: true });
  });

  it("draws one dark room per pending invite, and counts them toward the total", () => {
    const layout = house({ ...chapter(2, 3), invitedPending: 4 });
    const dark = layout.rooms.filter((room) => room.kind === "dark");
    expect(dark).toHaveLength(4);
    expect(layout.home).toBe(6);
    expect(layout.total).toBe(10);
  });

  it("counts exactly the rows given", () => {
    const { residents, classes: list } = chapter(7, 6);
    const layout = house({
      classes: list,
      residents: [...residents, member(null), member("c3", { alumni: true })],
      invitedPending: 4,
    });
    // 42 in classes, 1 with none; the alumnus is not drawn.
    expect(layout.home).toBe(43);
    expect(layout.total).toBe(47);
    expect(layout.rooms).toHaveLength(47);
  });

  it("puts your room on your class's floor, beside the door on the ground floor", () => {
    const { classes: list, residents } = chapter(3, 4);
    const me = residents[residents.length - 1]!;
    const layout = house({
      classes: list,
      residents,
      viewer: { memberId: me.id },
    });
    const mine = layout.rooms.find((room) => room.kind === "mine")!;
    expect(mine.resident).toBe(me);
    const ground = layout.floors.find((floor) => floor.ground)!;
    expect(ground.rooms).toContain(mine);
    expect(mine.x).toBe(layout.door.x + layout.door.width + GEOMETRY.roomGap);
    expect(layout.home).toBe(12);
  });

  it("keeps an empty seat for someone holding an invite, and does not count them home", () => {
    const layout = house({ ...chapter(2, 3), viewer: { seatClassId: "c1" } });
    const seat = layout.rooms.find((room) => room.kind === "mine")!;
    expect(seat.resident).toBeNull();
    expect(layout.floors.at(-1)!.rooms).toContain(seat);
    expect(layout.home).toBe(6);
    expect(layout.total).toBe(7);
  });

  it("never puts a room where the door stands", () => {
    const layout = house(chapter(2, 10));
    const ground = layout.floors.at(-1)!;
    const doorRowY = Math.max(...ground.rooms.map((room) => room.y));
    for (const room of ground.rooms.filter((r) => r.y === doorRowY)) {
      const overlaps =
        room.x < layout.door.x + layout.door.width &&
        room.x + GEOMETRY.room > layout.door.x;
      expect(overlaps).toBe(false);
    }
  });

  it("never puts two rooms in one place", () => {
    const layout = house({ ...chapter(9, 7), invitedPending: 5 });
    const places = new Set(layout.rooms.map((room) => `${room.x},${room.y}`));
    expect(places.size).toBe(layout.rooms.length);
  });

  it("rings members who joined since the viewer last looked, never the viewer", () => {
    const list = classes(1);
    const old = member("c0", { joinedAt: "2026-09-01T00:00:00.000Z" });
    const fresh = member("c0", { joinedAt: "2026-11-20T00:00:00.000Z" });
    const me = member("c0", { joinedAt: "2026-11-21T00:00:00.000Z" });
    const layout = house({
      classes: list,
      residents: [old, fresh, me],
      viewer: { memberId: me.id },
      seenAt: "2026-10-10T00:00:00.000Z",
    });
    const ringed = layout.rooms
      .filter((room) => room.ringed)
      .map((room) => room.resident?.id);
    expect(ringed).toEqual([fresh.id]);
    const unseen = house({ classes: list, residents: [old, fresh] });
    expect(unseen.rooms.some((room) => room.ringed)).toBe(false);
  });

  it.each([0, 1, 2, 9, 12])(
    "draws a chapter of %i classes cleanly",
    (count) => {
      const layout = house(chapter(count, count === 0 ? 0 : 5));
      expect(layout.floors).toHaveLength(count);
      expect(layout.width).toBeGreaterThan(0);
      expect(layout.body.height).toBeGreaterThan(0);
      // The roof covers the body whatever its width, and the gable sits on it.
      expect(layout.roof.right - layout.roof.left).toBe(
        layout.body.width + GEOMETRY.roofOverhang * 2,
      );
      expect(layout.gable.y + layout.gable.height).toBeLessThanOrEqual(
        layout.body.y,
      );
      // The door stands on the ground.
      expect(layout.door.y + layout.door.height).toBe(
        layout.body.y + layout.body.height,
      );
    },
  );

  it("keeps a one-class house a house: at least the narrowest width, with a door", () => {
    const layout = house(chapter(1, 1));
    const step = GEOMETRY.room + GEOMETRY.roomGap;
    expect(layout.body.width).toBe(
      GEOMETRY.bodyPad * 2 + GEOMETRY.floorWidthMin * step - GEOMETRY.roomGap,
    );
    expect(layout.rooms).toHaveLength(1);
  });

  it.each([47, 120])(
    "fits %i rooms without the house growing wider than a floor allows",
    (count) => {
      const list = classes(4);
      const residents = Array.from({ length: count }, (_, index) =>
        member(list[index % 4]!.id),
      );
      const layout = house({ classes: list, residents });
      const step = GEOMETRY.room + GEOMETRY.roomGap;
      expect(layout.body.width).toBeLessThanOrEqual(
        GEOMETRY.bodyPad * 2 + HOUSE_FLOOR_ROOMS_MAX * step,
      );
      expect(layout.rooms).toHaveLength(count);
      expect(
        new Set(layout.rooms.map((room) => `${room.x},${room.y}`)).size,
      ).toBe(count);
    },
  );

  it("gives every room one place in the order the lights come on, the same each time", () => {
    const input = chapter(5, 9);
    const first = house(input).rooms.map((room) => room.order);
    const again = house(input).rooms.map((room) => room.order);
    expect(first).toEqual(again);
    expect([...first].sort((a, b) => a - b)).toEqual(
      first.map((_, index) => index),
    );
    expect(
      houseBuildDuration(house(input), { stagger: 28, flicker: 600 }),
    ).toBe(44 * 28 + 600);
  });
});

describe("the blueprint", () => {
  it("is an empty house of dark rooms, nobody home", () => {
    const layout = layoutHouse(blueprintHouseInput(), GEOMETRY);
    expect(layout.floors).toHaveLength(4);
    expect(layout.home).toBe(24);
    expect(houseIsOutline("blueprint")).toBe(true);
    expect(houseIsOutline("outline")).toBe(true);
    expect(houseIsOutline("lit")).toBe(false);
  });

  it("is the house the sign-in lights up: empty, but not lines only", () => {
    expect(houseIsOutline("lightsOn")).toBe(false);
    expect(houseIsEmpty("lightsOn")).toBe(true);
    expect(houseIsEmpty("outline")).toBe(true);
    expect(houseIsEmpty("blueprint")).toBe(true);
    expect(houseIsEmpty("lit")).toBe(false);
  });

  it("is drawn to its roof's edge with no floor names, so it stands centred", () => {
    const layout = layoutHouse(blueprintHouseInput(), GEOMETRY);
    expect(layout.width).toBeGreaterThan(layout.roof.right);
    expect(houseDrawnWidth(layout, "lightsOn")).toBe(layout.roof.right);
    expect(houseDrawnWidth(layout, "outline")).toBe(layout.roof.right);
    expect(houseDrawnWidth(layout, "lit")).toBe(layout.width);
  });
});

describe("the unlabelled floor", () => {
  it("wraps to the classes' width instead of widening the house", () => {
    const narrow = layoutHouse(
      {
        classes: classes(3),
        residents: classes(3).flatMap((k) => [member(k.id), member(k.id)]),
        invitedPending: 0,
        viewer: null,
      },
      GEOMETRY,
    );
    const invited = layoutHouse(
      {
        classes: classes(3),
        residents: classes(3).flatMap((k) => [member(k.id), member(k.id)]),
        invitedPending: 17,
        viewer: null,
      },
      GEOMETRY,
    );
    expect(invited.body.width).toBe(narrow.body.width);
    expect(invited.rooms.filter((room) => room.kind === "dark")).toHaveLength(
      17,
    );
  });
});

describe("your room on a full floor", () => {
  it("stays on the door row when the ground floor needs a second row", () => {
    const list = classes(2);
    const residents = [
      member("c0"),
      ...Array.from({ length: 14 }, () => member("c1")),
    ];
    const me = residents[residents.length - 1]!;
    const layout = house({
      classes: list,
      residents,
      viewer: { memberId: me.id },
    });
    const ground = layout.floors.at(-1)!;
    const rows = new Set(ground.rooms.map((room) => room.y));
    expect(rows.size).toBe(2);
    const mine = layout.rooms.find((room) => room.kind === "mine")!;
    expect(mine.y).toBe(Math.max(...rows));
    expect(mine.x).toBe(layout.door.x + layout.door.width + GEOMETRY.roomGap);
    expect(ground.labelY).toBe(mine.y + GEOMETRY.room / 2);
  });

  it("sits nearest the door's side on an upper floor", () => {
    const list = classes(2);
    const residents = [
      ...Array.from({ length: 5 }, () => member("c0")),
      member("c1"),
    ];
    const me = residents[2]!;
    const layout = house({
      classes: list,
      residents,
      viewer: { memberId: me.id },
    });
    const top = layout.floors[0]!;
    const mine = layout.rooms.find((room) => room.kind === "mine")!;
    expect(top.rooms).toContain(mine);
    expect(mine.x).toBe(layout.door.x + layout.door.width + GEOMETRY.roomGap);
  });
});

describe("the wave's reach", () => {
  it("counts rooms from yours, and is never a fraction or NaN", async () => {
    const { houseReach, houseFarthestReach } = await import("./house-layout");
    expect(houseReach({ x: 0, y: 0 }, { x: 0, y: 0 }, 37)).toBe(0);
    expect(houseReach({ x: 74, y: 0 }, { x: 0, y: 0 }, 37)).toBe(2);
    expect(houseReach({ x: 74, y: 0 }, { x: 0, y: 0 }, 0)).toBe(0);
    const layout = house({ ...chapter(3, 4), viewer: { memberId: "m-none" } });
    expect(houseFarthestReach(layout, 37)).toBe(0);
  });
});
