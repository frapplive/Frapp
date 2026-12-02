import { contrastRatio, hsvToHex, parseHex } from "@repo/color";
import { pickRoleColor, ROLE_COLOR_PALETTE } from "@repo/validation";
import { describe, expect, it } from "vitest";

import { memberAvatarTint } from "./member-avatar-tint";

const AA_TEXT = 4.5;

function ratio(a: string, b: string): number {
  return contrastRatio(parseHex(a)!, parseHex(b)!);
}

describe("memberAvatarTint contrast", () => {
  // Every role color can reach an avatar (officers), so all ten are checked,
  // Sand (6.01) and Slate (5.44) included, not only the eight hashed hues.
  it.each(ROLE_COLOR_PALETTE.map((s) => [s.label, s.hex] as const))(
    "%s initials read at AA on their 14%% tint",
    (_label, hex) => {
      const tint = memberAvatarTint(hex);
      expect(tint.text).toBe(hex);
      expect(ratio(tint.text, tint.fill)).toBeGreaterThanOrEqual(AA_TEXT);
    },
  );

  // A custom role color (#5784, #5966) reaches an avatar the same way; the
  // picker's square is sampled across saturation and brightness, its darkest
  // and greyest edges included, one hue every 2 degrees.
  it("keeps every custom role color's initials at AA on their tint", () => {
    const picks: [number, string][] = [];
    for (let hue = 0; hue < 360; hue += 2) {
      for (const s of [0, 0.5, 1]) {
        for (const v of [0, 0.3, 1]) {
          picks.push([hue, pickRoleColor(hsvToHex({ h: hue, s, v }))!.hex]);
        }
      }
    }
    for (const [hue, hex] of picks) {
      const tint = memberAvatarTint(hex);
      expect(
        ratio(tint.text, tint.fill),
        `${hue}° ${hex}`,
      ).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it("reproduces the #3860 measurements, re-seated for the #3826 ladder", () => {
    // #3860 measured 18% over the old `--popover`: Orange `#443426` at 5.34:1,
    // Violet 4.79:1. 14% over the `--card` paints nearly the same fill
    // (`#43362B` on the 2026-11-12 card; `#3D2E2A` on the darker 2026-11-19
    // violet card, which only raises the initials' contrast).
    expect(memberAvatarTint("#F2994A").fill).toBe("#3D2E2A");
    expect(ratio("#F2994A", memberAvatarTint("#F2994A").fill)).toBeCloseTo(
      5.81,
      1,
    );
    expect(ratio("#B392F0", memberAvatarTint("#B392F0").fill)).toBeCloseTo(
      5.19,
      1,
    );
  });

  it("paints every hashed hue the fill legacy drew before #6515", () => {
    // The eight hues a member without a role color can hash to
    // (`MEMBER_HASH_HUES` in `@repo/hooks`), each with the fill the paint
    // gave while it lived there, so moving it changed no avatar.
    expect(
      Object.fromEntries(
        ROLE_COLOR_PALETTE.filter(
          (swatch) => swatch.key !== "sand" && swatch.key !== "slate",
        ).map((swatch) => [swatch.key, memberAvatarTint(swatch.hex).fill]),
      ),
    ).toMatchInlineSnapshot(`
      {
        "green": "#2A3633",
        "lime": "#36382F",
        "orange": "#3D2E2A",
        "periwinkle": "#2F3044",
        "rose": "#3D2B37",
        "sky": "#283541",
        "teal": "#23373B",
        "violet": "#342D41",
      }
    `);
  });
});
