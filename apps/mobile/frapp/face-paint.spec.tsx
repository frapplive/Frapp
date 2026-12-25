import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it } from "vitest";
import {
  memberAvatarPaintByHue,
  memberHashIndex,
  type MemberAvatarPaint,
} from "@repo/hooks/member-avatar-color";
import {
  MemberAvatarPaintContext,
  useMemberAvatarPaint,
} from "@repo/hooks/member-avatar-paint";
import { FacePaint } from "./face-paint";
import { faceTint } from "@repo/theme/phone";

/**
 * The new tree draws under the current app's root, which mounts the legacy
 * avatar paint in a context, where the fence's import rules can't see it
 * (`spec/ui/cutover.md` § The fence, "Not caught"). This is what holds a face
 * in the new tree to the new tokens.
 */
describe("the new Frapp's face paint on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => act(() => tree?.unmount()));

  it("tints a member from the faceTint tokens, over whatever the root mounted", () => {
    const legacy = memberAvatarPaintByHue((hue) => ({
      fill: "legacy-fill",
      text: hue,
    }));
    let paint: MemberAvatarPaint | null = null;
    function Probe() {
      paint = useMemberAvatarPaint();
      return null;
    }
    act(() => {
      tree = create(
        <MemberAvatarPaintContext value={legacy}>
          <FacePaint>
            <Probe />
          </FacePaint>
        </MemberAvatarPaintContext>,
      );
    });
    const id = "3f2c9a10-5b7e-4c1d-9a44-0e6f2b8d7c15";
    const slot = faceTint[memberHashIndex(id, faceTint.length)];
    expect(paint!(id, null)).toEqual(slot);
    // A role colour paints a name; a face keeps the member's own slot.
    expect(paint!(id, "#F2994A")).toEqual(slot);
  });
});
