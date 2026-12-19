import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFonts } from "expo-font";
import {
  fontWeight,
  lift,
  liftShine,
  shadow,
  type as typeRoles,
} from "@repo/theme/tokens";

import { FrappFonts } from "./fonts";
import { elevation, font, fontFaces, lifted, text } from "./theme";

/**
 * The phone's half of the tokens (#6444): everything comes from
 * `@repo/theme/tokens`, and this module adds only the React Native shapes.
 */
describe("the phone's type", () => {
  it("has a registered face for every weight the tokens name", () => {
    expect(Object.keys(font).sort()).toEqual(Object.keys(fontWeight).sort());
    for (const family of Object.values(font)) {
      expect(fontFaces).toHaveProperty(family);
    }
  });

  it("sets a display title in the light face, with its tracking in points", () => {
    const style = text("displayLarge");
    expect(style.fontFamily).toBe("Figtree_300Light");
    expect(style.fontSize).toBe(typeRoles.displayLarge.size);
    expect(style.lineHeight).toBe(typeRoles.displayLarge.lineHeight);
    expect(style.letterSpacing).toBeCloseTo(
      typeRoles.displayLarge.size * typeRoles.displayLarge.tracking,
    );
  });

  it("uses the role's own weight unless a line names another", () => {
    expect(text("body").fontFamily).toBe("Figtree_400Regular");
    expect(text("body", "bold").fontFamily).toBe("Figtree_700Bold");
    expect(text("body", "bold").fontSize).toBe(text("body").fontSize);
  });

  it("never sets fontWeight, which Android ignores for a static face", () => {
    for (const role of Object.keys(typeRoles) as (keyof typeof typeRoles)[]) {
      expect(text(role)).not.toHaveProperty("fontWeight");
    }
  });
});

describe("the phone's shadows", () => {
  it("writes a floating layer's shadow from its token", () => {
    const { y, blur, color } = shadow.float;
    expect(elevation("float")).toEqual({
      boxShadow: `0px ${y}px ${blur}px ${color}`,
    });
  });

  it("lifts a layer with its level's fill, edge and shadow, the light first", () => {
    const { y, blur, color } = shadow.float;
    expect(lifted("onPage")).toEqual({
      backgroundColor: lift.onPage.fill,
      borderColor: lift.onPage.edge,
      boxShadow: `inset 0px 1px 0px ${liftShine}, 0px ${y}px ${blur}px ${color}`,
    });
    // A sheet casts its own shadow, upward.
    expect(lifted("onDim", "sheet").boxShadow).toContain(
      `0px ${shadow.sheet.y}px`,
    );
  });
});

describe("the new tree's fonts", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    vi.mocked(useFonts).mockReturnValue([true, null]);
  });
  const draw = () => {
    act(() => {
      tree = create(
        <FrappFonts>
          <mark />
        </FrappFonts>,
      );
    });
    return tree!;
  };

  it("registers exactly the new tree's faces", () => {
    draw();
    expect(vi.mocked(useFonts)).toHaveBeenLastCalledWith(fontFaces);
  });

  it("draws nothing until the faces are registered", () => {
    vi.mocked(useFonts).mockReturnValue([false, null]);
    expect(draw().toJSON()).toBeNull();
  });

  it("draws once they are", () => {
    expect(draw().root.findAllByType("mark")).toHaveLength(1);
  });

  it("still draws when a face fails to load, in the system face", () => {
    vi.mocked(useFonts).mockReturnValue([false, new Error("no font")]);
    expect(draw().root.findAllByType("mark")).toHaveLength(1);
  });
});
