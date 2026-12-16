import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOUSE_STATES,
  type HouseInput,
  type HouseResident,
} from "@repo/validation/house-layout";
import { faceTint } from "@repo/theme/tokens";
import { House } from "./house";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CLASSES = [
  { id: "c1", name: "Fall 2025" },
  { id: "c2", name: "Fall 2026" },
];

const resident = (
  id: string,
  classId: string | null,
  extra: Partial<HouseResident> = {},
) => ({
  id,
  userId: `user-${id}`,
  name: `Member ${id}`,
  photo: null,
  classId,
  joinedAt: "2026-09-01T00:00:00.000Z",
  ...extra,
});

const INPUT: HouseInput = {
  classes: CLASSES,
  residents: [
    resident("a", "c1"),
    resident("b", "c1", { joinedAt: "2026-11-20T00:00:00.000Z" }),
    resident("me", "c2"),
    resident("loose", null),
  ],
  invitedPending: 2,
  viewer: { memberId: "me" },
  seenAt: "2026-11-01T00:00:00.000Z",
};

const CHAPTER = { name: "Northfield" };

/** jsdom has no matchMedia; a test says what the device asked for. */
function prefersReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation(() => ({
      matches: reduce,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

describe("House", () => {
  beforeEach(() => prefersReducedMotion(false));

  it("tells its counts in words, from the chapter's rows", () => {
    render(<House input={INPUT} state="lit" chapter={CHAPTER} />);
    expect(
      screen.getByRole("img", { name: "The chapter's house: 4 of 6 are home" }),
    ).toBeTruthy();
  });

  it("draws a lit room per member, a dark room per invite, and your room", () => {
    const { container } = render(
      <House input={INPUT} state="lit" chapter={CHAPTER} />,
    );
    expect(container.querySelectorAll('[data-room="lit"]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-room="dark"]')).toHaveLength(2);
    const mine = container.querySelector('[data-room="mine"]')!;
    expect(mine.className).toContain("fr:border-accent-primary");
  });

  // A bid still out (#6561), as the phone draws it: dashed and empty on
  // its class's floor.
  it("draws a room kept for a bid still out dashed, with no face", () => {
    const { container } = render(
      <House
        input={{
          ...INPUT,
          residents: [
            ...INPUT.residents,
            resident("out", "c2", { waiting: true }),
          ],
        }}
        state="lit"
        chapter={CHAPTER}
      />,
    );
    const out = container.querySelectorAll('[data-room="waiting"]');
    expect(out).toHaveLength(1);
    expect(out[0]!.className).toContain("fr:border-dashed");
    expect(out[0]!.querySelector("[role=img]")).toBeNull();
  });

  it("labels each class's floor, never the unlabelled one", () => {
    render(<House input={INPUT} state="lit" chapter={CHAPTER} />);
    expect(screen.getByText("Fall 2025")).toBeTruthy();
    expect(screen.getByText("Fall 2026")).toBeTruthy();
  });

  it("falls back to initials for a member with no photo", () => {
    render(
      <House
        input={INPUT}
        state="lit"
        chapter={CHAPTER}
        tintFor={() => faceTint[2]}
      />,
    );
    const face = screen.getByRole("img", { name: "Member a", hidden: true });
    expect(face.style.backgroundColor).not.toBe("");
  });

  it.each(HOUSE_STATES)("draws the %s state", (state) => {
    const { container } = render(
      <House input={INPUT} state={state} chapter={CHAPTER} />,
    );
    expect(
      container.querySelector(`[data-house-state="${state}"]`),
    ).toBeTruthy();
  });

  it("draws the blueprint and the gold outline as lines, with nobody in them", () => {
    for (const state of ["blueprint", "outline"] as const) {
      const { container, unmount } = render(<House state={state} />);
      expect(
        screen.getByRole("img", {
          name: "The outline of a house, empty so far",
        }),
      ).toBeTruthy();
      const rooms = container.querySelectorAll("[data-room]");
      expect(rooms.length).toBeGreaterThan(0);
      for (const room of rooms)
        expect(room.className).toContain("fr:border-dashed");
      expect(container.querySelector("[data-room] [role=img]")).toBeNull();
      if (state === "outline")
        expect(rooms[0]!.className).toContain("fr:border-house-gold");
      unmount();
    }
  });

  it("greys every light and takes your room's colour when an invite expires", () => {
    const { container } = render(
      <House
        input={{ ...INPUT, viewer: { seatClassId: "c2" } }}
        state="greyed"
        chapter={CHAPTER}
      />,
    );
    for (const room of container.querySelectorAll('[data-room="lit"]')) {
      expect(room.className).toContain("fr:bg-house-grey");
    }
    const seat = container.querySelector('[data-room="mine"]')!;
    expect(seat.className).not.toContain("accent");
  });

  it("rings the faces that are new only when showing new faces", () => {
    const { container, rerender } = render(
      <House input={INPUT} state="lit" chapter={CHAPTER} />,
    );
    expect(container.querySelectorAll("[data-room-ringed]")).toHaveLength(0);
    rerender(<House input={INPUT} state="newFaces" chapter={CHAPTER} />);
    expect(container.querySelectorAll("[data-room-ringed]")).toHaveLength(1);
  });

  it("scales the house as one piece to the width it is given", () => {
    render(<House input={INPUT} state="lit" chapter={CHAPTER} width={150} />);
    const house = screen.getByRole("img", { name: /are home/ });
    expect(house.style.width).toBe("150px");
  });

  it("animates the lights coming on, and stops when it leaves", () => {
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
    Element.prototype.animate = animate as unknown as Element["animate"];
    const { unmount } = render(
      <House input={INPUT} state="building" chapter={CHAPTER} />,
    );
    expect(animate).toHaveBeenCalled();
    unmount();
    expect(cancel).toHaveBeenCalledTimes(animate.mock.calls.length);
    delete (Element.prototype as Partial<Element>).animate;
  });

  it("sends a ring out from your room as it arrives, and one wave through the lit rooms", () => {
    const targets: Element[] = [];
    const animate = vi.fn(function (this: Element) {
      targets.push(this);
      return { cancel: vi.fn() } as unknown as Animation;
    });
    Element.prototype.animate = animate as unknown as Element["animate"];
    const { container, unmount } = render(
      <House input={INPUT} state="arriving" chapter={CHAPTER} />,
    );
    const ring = container.querySelector("[data-room-ring]")!;
    expect(ring).toBeTruthy();
    expect(targets).toContain(ring);
    expect(targets).toContain(container.querySelector('[data-room="mine"]'));
    const lit = [...container.querySelectorAll('[data-room="lit"]')];
    for (const room of lit) expect(targets).toContain(room);
    // Timed from the layout, so every delay is a number, even unlaid out.
    for (const call of animate.mock.calls as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ][]) {
      expect(Number.isFinite(Number(call[1].delay ?? 0))).toBe(true);
    }
    unmount();
    delete (Element.prototype as Partial<Element>).animate;
  });

  it("lights a kept seat with the rest, then lets it breathe", () => {
    const calls: [Element, KeyframeAnimationOptions][] = [];
    Element.prototype.animate = vi.fn(function (
      this: Element,
      _frames: Keyframe[],
      options: KeyframeAnimationOptions,
    ) {
      calls.push([this, options]);
      return { cancel: vi.fn() } as unknown as Animation;
    }) as unknown as Element["animate"];
    const { container, unmount } = render(
      <House
        input={{ ...INPUT, viewer: { seatClassId: "c2" } }}
        state="building"
        chapter={CHAPTER}
      />,
    );
    const seat = container.querySelector("[data-room-seat]")!;
    const breath = calls.find(
      ([element, options]) =>
        element === seat && options.iterations === Infinity,
    )!;
    const flicker = calls.find(
      ([element, options]) =>
        element === seat && options.iterations !== Infinity,
    )!;
    expect(Number(breath[1].delay)).toBeGreaterThan(Number(flicker[1].delay));
    unmount();
    delete (Element.prototype as Partial<Element>).animate;
  });

  it("shows a still house to someone who asked for less motion", () => {
    prefersReducedMotion(true);
    const animate = vi.fn();
    Element.prototype.animate = animate as unknown as Element["animate"];
    for (const state of HOUSE_STATES) {
      const { unmount } = render(
        <House input={INPUT} state={state} chapter={CHAPTER} />,
      );
      unmount();
    }
    expect(animate).not.toHaveBeenCalled();
    delete (Element.prototype as Partial<Element>).animate;
  });
});
