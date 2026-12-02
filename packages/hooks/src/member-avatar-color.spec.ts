import { describe, expect, it } from "vitest";

import {
  MEMBER_HASH_HUES,
  fnv1a32,
  memberAvatarHue,
  memberAvatarPaintByHue,
  memberAvatarPaintBySlot,
  memberHashHue,
  memberHashIndex,
} from "./member-avatar-color";

describe("fnv1a32", () => {
  it("matches the published 32-bit FNV-1a test vectors", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });
});

describe("MEMBER_HASH_HUES", () => {
  it("is the #3860 order: the role palette minus Sand and Slate", () => {
    // Reordering this list recolors every member: a deliberate change only.
    expect(MEMBER_HASH_HUES).toEqual([
      "#F2994A", // Orange
      "#F47FA4", // Rose
      "#B392F0", // Violet
      "#8FA8FF", // Periwinkle
      "#5CC8F0", // Sky
      "#3DD6C4", // Teal
      "#6FD08C", // Green
      "#C5E06A", // Lime
    ]);
  });
});

describe("memberHashHue", () => {
  it("is stable for a given id, whatever its case", () => {
    // Pinned outputs: if these move, every member's avatar changed color.
    const pinned: Record<string, string> = {
      "00000000-0000-0000-0000-000000000001": "#6FD08C", // Green
      "3f2504e0-4f89-11d3-9a0c-0305e82c3301": "#F2994A", // Orange
      "c56a4180-65aa-42ec-a945-5fd21dec0538": "#8FA8FF", // Periwinkle
    };
    for (const [id, hue] of Object.entries(pinned)) {
      expect(memberHashHue(id)).toBe(hue);
      expect(memberHashHue(id.toUpperCase())).toBe(hue);
    }
  });

  it("splits ids evenly across the eight hues", () => {
    // A deterministic stream of v4-shaped ids (LCG), so the run is repeatable.
    let seed = 0x2f6b1d3c;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed.toString(16).padStart(8, "0");
    };
    const counts = new Map<string, number>();
    const total = 80_000;
    for (let i = 0; i < total; i += 1) {
      const a = next();
      const b = next();
      const c = next();
      const d = next();
      const id = `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4)}${d}`;
      const hue = memberHashHue(id);
      counts.set(hue, (counts.get(hue) ?? 0) + 1);
    }
    expect(counts.size).toBe(MEMBER_HASH_HUES.length);
    const even = total / MEMBER_HASH_HUES.length;
    for (const count of counts.values()) {
      expect(Math.abs(count - even) / even).toBeLessThan(0.05);
    }
  });
});

describe("memberAvatarHue", () => {
  it("takes the member's role color when their role colors their name", () => {
    expect(memberAvatarHue("any-id", "#6FD08C")).toBe("#6FD08C");
    expect(memberAvatarHue("any-id", "#d9b99b")).toBe("#D9B99B");
  });

  it("falls back to the hashed hue without a palette role color", () => {
    const id = "c56a4180-65aa-42ec-a945-5fd21dec0538";
    expect(memberAvatarHue(id, null)).toBe(memberHashHue(id));
    expect(memberAvatarHue(id, undefined)).toBe(memberHashHue(id));
    // An off-palette legacy value paints nothing it wasn't checked for.
    expect(memberAvatarHue(id, "#FFD700")).toBe(memberHashHue(id));
  });
});

describe("memberHashIndex", () => {
  it("is the member's slot in a set of any size, whatever the id's case", () => {
    const id = "3f2c9a10-5b7e-4c1d-9a44-0e6f2b8d7c15";
    for (const count of [6, 8, 12]) {
      const slot = memberHashIndex(id, count);
      expect(slot).toBe(fnv1a32(id) % count);
      expect(memberHashIndex(id.toUpperCase(), count)).toBe(slot);
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(slot).toBeLessThan(count);
    }
  });

  it("is the slot the hashed hue has always used", () => {
    // `memberHashHue` is the legacy contract (#3860): the same member, the
    // same one of eight hues. The index must not move it.
    const id = "9d1b7c52-0a3e-4f66-8b21-6c5e4d3f2a10";
    expect(memberHashHue(id)).toBe(
      MEMBER_HASH_HUES[memberHashIndex(id, MEMBER_HASH_HUES.length)],
    );
  });
});

describe("memberAvatarPaintByHue", () => {
  it("hands a tree's tint the hue the member's name wears", () => {
    const paint = memberAvatarPaintByHue((hue) => ({
      fill: `over-${hue}`,
      text: hue,
    }));
    const id = "3f2c9a10-5b7e-4c1d-9a44-0e6f2b8d7c15";
    expect(paint(id, "#6FD08C")).toEqual({
      fill: "over-#6FD08C",
      text: "#6FD08C",
    });
    // No role color, or one off the palette: the stable hashed hue.
    const hashed = memberHashHue(id);
    expect(paint(id, null)).toEqual({ fill: `over-${hashed}`, text: hashed });
    expect(paint(id, "#FFD700")).toEqual({
      fill: `over-${hashed}`,
      text: hashed,
    });
  });
});

describe("memberAvatarPaintBySlot", () => {
  const tints = [
    { fill: "fill-0", text: "text-0" },
    { fill: "fill-1", text: "text-1" },
    { fill: "fill-2", text: "text-2" },
  ] as const;

  it("gives a member their stable slot in the tree's own tints, whatever their role", () => {
    const paint = memberAvatarPaintBySlot(tints);
    const id = "3f2c9a10-5b7e-4c1d-9a44-0e6f2b8d7c15";
    const slot = tints[memberHashIndex(id, tints.length)];
    expect(paint(id, null)).toBe(slot);
    // A role color paints a name, never a face, in a tree that tints by slot.
    expect(paint(id, "#6FD08C")).toBe(slot);
    expect(paint(id.toUpperCase(), undefined)).toBe(slot);
  });

  it("reaches every tint across a chapter's worth of members", () => {
    const paint = memberAvatarPaintBySlot(tints);
    const seen = new Set(
      Array.from({ length: 60 }, (_, i) => paint(`member-${i}`, null).fill),
    );
    expect(seen.size).toBe(tints.length);
  });
});
