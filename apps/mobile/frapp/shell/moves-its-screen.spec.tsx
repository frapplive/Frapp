import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { useMovePage, useStillHere } from "@repo/hooks/still-here";
import { MovesItsScreen } from "./moves-its-screen";

/** A screen with a form on it, and what the router says of the screen. */
function opened() {
  let inFront = true;
  const waiting = new Set<() => void>();
  const navigation = {
    isFocused: () => inFront,
    addListener: (_: "focus", listener: () => void) => {
      waiting.add(listener);
      return () => void waiting.delete(listener);
    },
  };
  let landed!: ReturnType<typeof useMovePage>;
  function Form() {
    landed = useMovePage(useStillHere());
    return null;
  }
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <MovesItsScreen navigation={navigation}>
        <Form />
      </MovesItsScreen>,
    );
  });
  return {
    land: (move: () => void) => act(() => landed(move)),
    cover: () => (inFront = false),
    comeBack: () =>
      act(() => {
        inFront = true;
        [...waiting].forEach((listener) => listener());
      }),
    close: () => act(() => tree.unmount()),
  };
}

it("leaves at once while the form is in front", () => {
  const move = vi.fn();
  opened().land(move);
  expect(move).toHaveBeenCalledOnce();
});

it("waits under what has opened over it, and leaves once it is come back to", () => {
  const screen = opened();
  const move = vi.fn();
  screen.cover();
  screen.land(move);
  expect(move).not.toHaveBeenCalled();
  screen.comeBack();
  expect(move).toHaveBeenCalledOnce();
  screen.comeBack();
  expect(move).toHaveBeenCalledOnce();
});

it("moves nothing once the form was gone back from", () => {
  const screen = opened();
  const move = vi.fn();
  screen.close();
  screen.land(move);
  expect(move).not.toHaveBeenCalled();
});
