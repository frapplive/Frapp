import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { BehindPage } from "../in-front/in-front.phone";
import { contentIsLoading, setContentGate } from "./hold-content.model";
import { useHoldContent as useOnPhone } from "./hold-content.phone";
import { HoldContent } from "./hold-content.web";

let tree: ReactTestRenderer | undefined;
const show = (what: Parameters<typeof create>[0]) =>
  act(() => {
    tree = create(what);
  });
const leave = () => {
  act(() => tree?.unmount());
  tree = undefined;
};
afterEach(leave);

function OnPhone() {
  useOnPhone();
  return null;
}

it("holds a page's content until the loading shape is gone", () => {
  const release = vi.fn();
  const hold = vi.fn(() => release);
  setContentGate(hold);
  show(<HoldContent />);
  expect(hold).toHaveBeenCalledOnce();
  expect(contentIsLoading()).toBe(true);
  leave();
  expect(release).toHaveBeenCalledOnce();
  expect(contentIsLoading()).toBe(false);
});

it("hands a gate that comes late what is already loading", () => {
  show(<HoldContent />);
  const release = vi.fn();
  setContentGate(() => release);
  leave();
  expect(release).toHaveBeenCalledOnce();
});

it("never holds the screen in front for one under it", () => {
  show(createElement(BehindPage.Provider, { value: true }, <OnPhone />));
  expect(contentIsLoading()).toBe(false);
  show(<OnPhone />);
  expect(contentIsLoading()).toBe(true);
});
