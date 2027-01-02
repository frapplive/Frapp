import { AccessibilityInfo } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { LinkButton } from "../link-button/link-button.web";
import { dismissToast, errorToast, toast } from "./toast-store";
import { toastLook } from "./toast.look";
import { Toaster as PhoneToaster } from "./toast.phone";
import { toastStates } from "./toast.states";
import { Toaster as WebToaster } from "./toast.web";

vi.mock("@radix-ui/react-toast", () => {
  const Bare = ({ children }: { children: React.ReactNode }) => children;
  return {
    Provider: Bare,
    Root: "li",
    Description: "p",
    Action: Bare,
    Close: Bare,
    Viewport: "ol",
  };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("expo-router", () => ({ usePathname: () => "/" }));
vi.mock("../layer/layer.phone", () => ({
  Layer: ({ children }: { children: React.ReactNode }) => children,
}));

const listens = {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};
vi.stubGlobal("window", { ...listens, setTimeout, clearTimeout });
vi.stubGlobal("document", { ...listens, querySelectorAll: () => [] });

afterEach(() => act(() => void dismissToast()));

describe.each(Object.entries(toastStates))(
  "%s",
  (_, { draws, words: says, ...what }) => {
    it("draws its parts and its words, in one look on both", () => {
      if (what.failed) errorToast(what.said);
      else toast(what.said);
      const web = draw(WebToaster, {});
      const phone = draw(PhoneToaster, {});
      expect(partsOnWeb(toastLook, web)).toEqual(draws);
      expect(partsOnPhone(toastLook, phone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(toastLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
    });
  },
);

it("is still showing, once, when the root that drew it is drawn again", () => {
  errorToast({ line: "Couldn't react" });
  let first!: ReactTestRenderer;
  act(() => void (first = create(<WebToaster />)));
  const said = words(first.root);
  expect(said).toContain("Couldn't react");
  act(() => first.unmount());
  expect(words(draw(WebToaster, {}))).toEqual(said);
});

it("tells a screen reader more than its line says", () => {
  const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
  const action = { label: "Undo", onAction: () => {} };
  toast({ line: "Moved Exec", spoken: "Exec moved to 2 of 3", action });
  const web = draw(WebToaster, {});
  const heard = web.find(({ props }) => props.altText !== undefined);
  expect(heard.props.altText).toMatch(/^Exec moved to 2 of 3/);
  const phone = draw(PhoneToaster, {});
  expect(said).toHaveBeenCalledExactlyOnceWith(heard.props.altText);
  for (const drawn of [web, phone]) {
    expect(words(drawn).join(" ")).toContain("Moved Exec");
    expect(words(drawn).join(" ")).not.toContain("2 of 3");
  }
});

it("narrows with the window, and breaks its line before what can be done", () => {
  expect(toastLook.parts.box.base.flexShrink).toBe(1);
  expect(toastLook.parts.line.base.flexShrink).toBe(1);
  errorToast({ line: "Couldn't save", retry: () => {} });
  const link = draw(WebToaster, {}).findByType(LinkButton);
  let holds = link.parent!;
  while (typeof holds.type !== "string") holds = holds.parent!;
  expect(holds.props.className).toContain("fr:shrink-0");
});
