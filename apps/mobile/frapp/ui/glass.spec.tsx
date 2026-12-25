import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Platform, View } from "react-native";
import { isLiquidGlassAvailable } from "expo-glass-effect";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { color, glass } from "@repo/theme/phone";
import {
  EdgeBlur,
  Glass,
  GlassBackdrop,
  resolveGlassMode,
} from "@/frapp/ui/glass";
import { FrappUi } from "@/frapp/ui/provider";

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

/**
 * The Glass primitive (#6446): which recipe each phone gets, and that a
 * member who asked for less transparency gets none.
 */
describe("which glass a phone draws", () => {
  const base = {
    reduceTransparency: false,
    systemGlass: false,
    androidBlurs: false,
  };

  it("is solid under Reduce Transparency, on every phone and whatever else is true", () => {
    for (const os of ["ios", "android", "web"]) {
      expect(
        resolveGlassMode({
          os,
          reduceTransparency: true,
          systemGlass: true,
          androidBlurs: true,
        }),
      ).toBe("solid");
    }
  });

  it("is the system's own glass where an iPhone has it, and the recipe's blur where it doesn't", () => {
    expect(resolveGlassMode({ ...base, os: "ios", systemGlass: true })).toBe(
      "system",
    );
    expect(resolveGlassMode({ ...base, os: "ios" })).toBe("blur");
    expect(resolveGlassMode({ ...base, os: "web" })).toBe("blur");
  });

  it("is near solid on Android until the one switch turns its blur on", () => {
    expect(resolveGlassMode({ ...base, os: "android" })).toBe("tinted");
    expect(
      resolveGlassMode({ ...base, os: "android", androidBlurs: true }),
    ).toBe("blur");
    // The system's glass is an iPhone's: the flag means nothing elsewhere.
    expect(
      resolveGlassMode({ ...base, os: "android", systemGlass: true }),
    ).toBe("tinted");
  });
});

describe("Glass", () => {
  let tree: ReactTestRenderer | undefined;
  const reduceTransparency = vi.mocked(
    AccessibilityInfo.isReduceTransparencyEnabled,
  );
  const listen = vi.mocked(AccessibilityInfo.addEventListener);

  beforeEach(() => {
    reduceTransparency.mockResolvedValue(false);
    listen.mockClear();
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(false);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Glass />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const frame = () =>
    flat(tree!.root.findByProps({ testID: "glass" }).props.style);
  const blurs = () => tree!.root.findAllByType("BlurView" as never).length;
  const systems = () => tree!.root.findAllByType("GlassView" as never).length;

  it("blurs under the thin fill on an iPhone without the system's glass", async () => {
    await draw();
    expect(blurs()).toBe(1);
    expect(systems()).toBe(0);
    expect(frame().borderColor).toBe(glass.edge);
  });

  it("draws the system's glass where the iPhone has it, with nothing layered on it", async () => {
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    await draw();
    expect(systems()).toBe(1);
    expect(blurs()).toBe(0);
    expect(tree!.root.findAllByType("Svg" as never)).toHaveLength(0);
  });

  it("falls back to an opaque surface when Reduce Transparency is on", async () => {
    reduceTransparency.mockResolvedValue(true);
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    await draw();
    expect(blurs()).toBe(0);
    expect(systems()).toBe(0);
    expect(frame().backgroundColor).toBe(color.float);
    // Opaque: a colour with no alpha, not the near-solid glass fill.
    expect(color.float).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("goes solid the moment the member turns Reduce Transparency on", async () => {
    await draw();
    expect(blurs()).toBe(1);
    const changed = listen.mock.calls.find(
      ([name]) => (name as string) === "reduceTransparencyChanged",
    )?.[1] as unknown as ((on: boolean) => void) | undefined;
    expect(changed).toBeDefined();
    act(() => changed!(true));
    expect(blurs()).toBe(0);
    expect(frame().backgroundColor).toBe(color.float);
  });

  it("blurs on Android only where it is handed a target, and is tinted without one (#7834)", async () => {
    const os = Platform.OS;
    const version = Platform.Version;
    Platform.OS = "android";
    (Platform as { Version: number | string }).Version = 34;
    try {
      await draw();
      expect(blurs()).toBe(0);
      expect(frame().backgroundColor).toBe(glass.fillSolid);
      const target = { current: null as View | null };
      await act(async () => {
        tree = create(
          <FrappUi>
            <GlassBackdrop value={target}>
              <Glass />
            </GlassBackdrop>
          </FrappUi>,
        );
      });
      expect(blurs()).toBe(1);
      // Before Android 12 expo-blur doesn't blur at all: near solid, not
      // see-through and sharp.
      (Platform as { Version: number | string }).Version = 30;
      await act(async () => {
        tree = create(
          <FrappUi>
            <GlassBackdrop value={target}>
              <Glass />
            </GlassBackdrop>
          </FrappUi>,
        );
      });
      expect(blurs()).toBe(0);
      expect(frame().backgroundColor).toBe(glass.fillSolid);
    } finally {
      Platform.OS = os;
      (Platform as { Version: number | string }).Version = version;
    }
  });

  it("a forced mode wins, so the gallery can show all four side by side", async () => {
    await act(async () => {
      tree = create(<Glass mode="tinted" />);
    });
    expect(blurs()).toBe(0);
    expect(frame().backgroundColor).toBe(glass.fillSolid);
  });
});

/**
 * The blur under a floating header (#7834, Paul's device test 2026-12-14):
 * messages never read sharp under the clock or through the header's glass.
 */
describe("EdgeBlur", () => {
  let tree: ReactTestRenderer | undefined;
  const reduceTransparency = vi.mocked(
    AccessibilityInfo.isReduceTransparencyEnabled,
  );

  beforeEach(() => {
    reduceTransparency.mockResolvedValue(false);
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    backdrop: { current: View | null } | null = null,
    side: "top" | "bottom" = "top",
    thins?: number,
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <GlassBackdrop value={backdrop}>
            <EdgeBlur height={134} thins={thins} side={side} />
          </GlassBackdrop>
        </FrappUi>,
      );
    });
  };
  const layers = () =>
    tree!.root.findAllByType("BlurView" as never).map((node) => ({
      ...(flat(node.props.style) as { height: number }),
      strength: node.props.intensity as number,
    }));
  const stops = () =>
    tree!.root.findAllByType("Stop" as never).map((node) => ({
      at: Number(node.props.offset),
      much: node.props.stopOpacity as number,
    }));

  it("thins out all the way down, with no line where it stops (Paul, 2026-12-22)", async () => {
    await draw();
    const edge = tree!.root.findByProps({ testID: "edge-blur" });
    expect(flat(edge.props.style).height).toBe(134);
    expect(edge.props.pointerEvents).toBe("none");
    // Every layer hangs off the top, so none starts at a line of its own.
    const drawn = layers();
    for (const layer of drawn) expect(layer).toMatchObject({ top: 0 });
    // The longest reaches the end; each one inside it is shorter and
    // stronger, so the blur only ever gathers toward the clock.
    expect(drawn[0]!.height).toBe(134);
    for (const [index, layer] of drawn.entries()) {
      if (index === 0) continue;
      expect(layer.height).toBeLessThan(drawn[index - 1]!.height);
      expect(layer.strength).toBeGreaterThan(drawn[index - 1]!.strength);
    }
    // Where the header ends (its last fifth) only the faintest are left, so
    // the messages there are part readable. The old band had 52 here.
    const atHeadersEnd = drawn.filter((layer) => layer.height > 134 * 0.8);
    expect(
      atHeadersEnd.reduce((sum, layer) => sum + layer.strength, 0),
    ).toBeLessThan(10);
    // The tint falls the whole way too, and is gone by the end.
    const tint = stops().map((stop) => stop.much);
    expect(tint).toEqual([...tint].sort((a, b) => b - a));
    expect(new Set(tint).size).toBe(tint.length);
    expect(stops().at(-1)).toEqual({ at: 1, much: 0 });
    // Behind the clock, its top two fifths, a message is mostly ground.
    for (const { at, much } of stops())
      if (at <= 0.4) expect(much).toBeGreaterThanOrEqual(0.7);
  });

  it("changes a little at each layer's end, never enough to slice a letter", async () => {
    await draw();
    // Blurs over one another add up as the root of their squares.
    const together = layers().map((_, index, all) =>
      Math.hypot(...all.slice(0, index + 1).map((layer) => layer.strength)),
    );
    for (const [index, much] of together.entries()) {
      // Under this it is less than half a point of blur: nothing to see.
      if (much < 3) continue;
      expect(much / together[index - 1]!).toBeLessThan(1.75);
    }
  });

  it("is as strong on Android, where only the top layer over a spot shows", async () => {
    await draw();
    const own = layers().map((layer) => layer.strength);
    const os = Platform.OS;
    const version = Platform.Version;
    Platform.OS = "android";
    (Platform as { Version: number | string }).Version = 34;
    try {
      act(() => tree!.unmount());
      await draw({ current: null });
      const drawn = layers().map((layer) => layer.strength);
      expect(drawn).toHaveLength(own.length);
      expect(drawn.at(-1)).toBeCloseTo(Math.hypot(...own));
    } finally {
      Platform.OS = os;
      (Platform as { Version: number | string }).Version = version;
    }
  });

  it("thins over its last part only where it is told to, full until then", async () => {
    await draw(null, "bottom", 32);
    const drawn = layers() as {
      bottom: number;
      height: number;
      strength: number;
    }[];
    expect(drawn[0]!.bottom + drawn[0]!.height).toBe(134);
    // The strongest runs from the screen's edge to within 32 of the end,
    // which is where the composer's top is; the rest only fill those 32.
    const strongest = drawn.pop()!;
    expect(strongest.bottom).toBe(0);
    expect(strongest.height).toBeGreaterThanOrEqual(134 - 32);
    // Around and under the box, as strong as the box's own glass (#8185).
    expect(strongest.strength).toBe(glass.blur * 2);
    for (const layer of drawn) expect(layer.bottom).toBe(134 - 32);
    expect(stops()[0]!.at).toBeGreaterThanOrEqual((134 - 32) / 134);
    expect(stops().at(-1)).toEqual({ at: 1, much: 0 });
  });

  it("hangs off the foot under the composer, the same blur mirrored (#8185)", async () => {
    await draw(null, "bottom");
    const edge = tree!.root.findByProps({ testID: "edge-blur-bottom" });
    expect(flat(edge.props.style)).toMatchObject({ bottom: 0, height: 134 });
    expect(flat(edge.props.style).top).toBeUndefined();
    const drawn = layers();
    expect(drawn[0]!.height).toBe(134);
    for (const layer of drawn) expect(layer).toMatchObject({ bottom: 0 });
    // Strongest at the foot, nothing at its top.
    const gradient = tree!.root.findByType("LinearGradient" as never);
    expect(gradient.props).toMatchObject({ y1: "1", y2: "0" });
    expect(stops().at(-1)).toEqual({ at: 1, much: 0 });
  });

  it("is near solid where nothing blurs, so text never shows sharp under the clock", async () => {
    const os = Platform.OS;
    const version = Platform.Version;
    Platform.OS = "android";
    (Platform as { Version: number | string }).Version = 30;
    try {
      await draw({ current: null });
      expect(layers()).toHaveLength(0);
      // Under the clock, which is the top two fifths.
      for (const { at, much } of stops())
        if (at < 0.5) expect(much).toBeGreaterThan(0.9);
    } finally {
      Platform.OS = os;
      (Platform as { Version: number | string }).Version = version;
    }
  });

  it("is the solid ground under Reduce Transparency", async () => {
    reduceTransparency.mockResolvedValue(true);
    await draw();
    expect(layers()).toHaveLength(0);
    // The whole header, which ends about seven eighths of the way down.
    const solid = stops().filter((stop) => stop.much === 1);
    expect(solid[0]!.at).toBe(0);
    expect(solid.at(-1)!.at).toBeGreaterThan(0.85);
    expect(stops().at(-1)).toEqual({ at: 1, much: 0 });
  });
});
