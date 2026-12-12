import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { JOIN_WORDS } from "@repo/validation";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { MovedInTile } from "./moved-in-tile";

/**
 * "Jordan Reyes moved in" in the chapter's channel on the phone (Cutover
 * 4.2, #6560): a room tile drawn from `joined_at`, never a message, so it
 * offers nothing to press. Where it sits is `placeMovedIn`'s, held by its
 * own spec in `@repo/hooks`. Made-up people.
 */
describe("the moved-in tile", () => {
  it("draws the face in a lit room and the line, with nothing to press", () => {
    let tree: ReactTestRenderer | undefined;
    act(() => {
      tree = create(
        <FrappUi>
          <MovedInTile
            arrival={{
              id: "m-jordan",
              name: "Jordan Reyes",
              at: "2026-11-30T12:00:00.000Z",
              photo: null,
            }}
          />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain(JOIN_WORDS.movedIn("Jordan Reyes"));
    expect(
      tree!.root.findAll((node) => typeof node.props.onPress === "function"),
    ).toHaveLength(0);
    act(() => tree!.unmount());
  });
});
