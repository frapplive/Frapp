import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "react-native-reanimated";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));

import { motion, timing } from "../../theme";
import { FrappUi } from "../../ui/provider";
import { FrontDoor } from "./front-door";

/**
 * The phone's front door (Cutover 4.2, #6560): the parent re-renders while
 * the door swings (the door flag is written, the steps change), and the
 * swing and its wait must carry on, not start over.
 */
describe("the phone's front door", () => {
  let tree: ReactTestRenderer | undefined;
  const FACE = { name: "Jordan Reyes", photo: null };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(useReducedMotion).mockReturnValue(false);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const door = (onOpen: () => void, onInside: () => void) => (
    <FrappUi>
      <FrontDoor
        firstName="Jordan"
        face={FACE}
        onOpen={onOpen}
        onInside={onInside}
      />
    </FrappUi>
  );

  it("a parent re-rendering mid-swing neither restarts the wait nor opens the door twice", () => {
    const opened = vi.fn();
    const inside = vi.fn();
    act(() => {
      tree = create(
        door(
          () => opened(),
          () => inside(),
        ),
      );
    });
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat);
    });
    expect(opened).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(motion.context.duration);
    });
    // New inline callbacks, as a parent re-render hands down.
    act(() => {
      tree!.update(
        door(
          () => opened(),
          () => inside(),
        ),
      );
    });
    act(() => {
      vi.advanceTimersByTime(motion.signature.duration);
    });
    expect(inside).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
