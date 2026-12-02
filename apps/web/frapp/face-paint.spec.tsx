import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  memberAvatarPaintByHue,
  memberHashIndex,
  type MemberAvatarPaint,
} from "@repo/hooks/member-avatar-color";
import {
  MemberAvatarPaintContext,
  useMemberAvatarPaint,
} from "@repo/hooks/member-avatar-paint";
import { faceTint } from "@repo/theme/tokens";
import { FacePaint } from "./face-paint";

/**
 * The new tree draws under the current app's root, which mounts the legacy
 * avatar paint in a context, where the fence's import rules can't see it
 * (`spec/ui/cutover.md` § The fence, "Not caught"). This is what holds a face
 * in the new tree to the new tokens.
 */
describe("the new Frapp's face paint", () => {
  function paintUnder(legacy: MemberAvatarPaint) {
    let paint: MemberAvatarPaint | null = null;
    function Probe() {
      paint = useMemberAvatarPaint();
      return null;
    }
    render(
      <MemberAvatarPaintContext value={legacy}>
        <FacePaint>
          <Probe />
        </FacePaint>
      </MemberAvatarPaintContext>,
    );
    return paint!;
  }

  it("tints a member from the faceTint tokens, over whatever the root mounted", () => {
    const legacy = memberAvatarPaintByHue((hue) => ({
      fill: "legacy-fill",
      text: hue,
    }));
    const paint = paintUnder(legacy);
    const id = "3f2c9a10-5b7e-4c1d-9a44-0e6f2b8d7c15";
    const slot = faceTint[memberHashIndex(id, faceTint.length)];
    expect(paint(id, null)).toEqual(slot);
    // A role colour paints a name; a face keeps the member's own slot.
    expect(paint(id, "#F2994A")).toEqual(slot);
  });
});
