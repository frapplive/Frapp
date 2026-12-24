/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import * as expoRouter from "expo-router";
import { expect, it, vi } from "vitest";
import { tellOpenedAgain, useOpenedAgain } from "./opened-again";

const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

it("tells the screen in front, as it is drawn now, and none under it", () => {
  const first = vi.fn();
  const then = vi.fn();
  const screen = renderHook(({ goBack }) => useOpenedAgain(goBack), {
    initialProps: { goBack: first },
  });
  screen.rerender({ goBack: then });
  tellOpenedAgain();
  expect(first).not.toHaveBeenCalled();
  expect(then).toHaveBeenCalledTimes(1);

  act(() => blur());
  tellOpenedAgain();
  expect(then).toHaveBeenCalledTimes(1);
  act(() => refocus());
  tellOpenedAgain();
  expect(then).toHaveBeenCalledTimes(2);

  screen.unmount();
  tellOpenedAgain();
  expect(then).toHaveBeenCalledTimes(2);
});
