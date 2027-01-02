import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/react-native";
import { useRouter } from "expo-router";
import { useMovePage, useStillHere } from "@repo/hooks/still-here";

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
}));

import { FRAPP_ERROR_WORDS, NOT_FOUND_WORDS } from "@repo/validation";
import { HOME_PATH } from "@/frapp/shell/places";
import { NotFoundScreen } from "@/frapp/shell/not-found-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { readRatingRecord } from "@/lib/rating/rating-record";
import { screenText } from "@/test/screen-text";
import {
  FrappLayoutError,
  frappStackScreenLayout,
  frappTabScreenLayout,
} from "./frapp-error";

const control = vi.hoisted(() => ({ throws: true }));

function Fails() {
  if (control.throws) throw new Error("boom");
  return null;
}

/**
 * The new tree's own error and not-found screens on the phone (3H, #7693;
 * boards P3HPhoneError, P3HPhoneNotFound).
 */
describe("the new Frapp's error boundary on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  let blur: (() => void) | null = null;
  const navigation = {
    isFocused: () => true,
    addListener: (_: "blur" | "focus", callback: () => void) => {
      blur = callback;
      return () => {
        blur = null;
      };
    },
  };
  beforeEach(() => {
    vi.clearAllMocks();
    control.throws = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const mount = async (
    layout: typeof frappStackScreenLayout,
    params: object = { id: "1" },
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          {layout({
            route: { name: "event", params },
            navigation,
            children: <Fails />,
          })}
        </FrappUi>,
      );
    });
    return tree!;
  };
  const backs = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Back"),
    );

  it("draws the error card in the new look and reports once, with the route", async () => {
    const drawn = screenText(await mount(frappStackScreenLayout));
    expect(drawn).toContain(FRAPP_ERROR_WORDS.broke);
    expect(drawn).toContain(FRAPP_ERROR_WORDS.brokeLine);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Sentry.captureException).mock.calls[0]![1]).toEqual({
      tags: { error_boundary: "frapp-screen", route_path: "/event" },
    });
    // The rating prompt sits out the week after (#9409).
    expect((await readRatingRecord("me"))?.crashedAt).toBeTypeOf("number");
  });

  it("keeps a way back on a pushed screen, and none on a tab", async () => {
    await mount(frappStackScreenLayout);
    expect(backs().length).toBeGreaterThan(0);
    act(() => tree!.unmount());
    await mount(frappTabScreenLayout);
    expect(backs()).toHaveLength(0);
  });

  it("draws the screen again on Retry once the failure has passed", async () => {
    await mount(frappStackScreenLayout);
    control.throws = false;
    const retry = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Try again",
    );
    await act(async () => retry.props.onPress());
    expect(screenText(tree!)).not.toContain(FRAPP_ERROR_WORDS.broke);
  });

  it("clears when the screen is opened for something else", async () => {
    await mount(frappStackScreenLayout, { id: "1" });
    expect(screenText(tree!)).toContain(FRAPP_ERROR_WORDS.broke);
    control.throws = false;
    await act(async () => {
      tree!.update(
        <FrappUi>
          {frappStackScreenLayout({
            route: { name: "event", params: { id: "2" } },
            navigation,
            children: <Fails />,
          })}
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).not.toContain(FRAPP_ERROR_WORDS.broke);
  });

  it("keeps a form's late save from leaving the screen opened over it", async () => {
    let landed!: ReturnType<typeof useMovePage>;
    function Form() {
      const movePage = useMovePage(useStillHere());
      useEffect(() => {
        landed = movePage;
      }, [movePage]);
      return null;
    }
    await act(async () => {
      tree = create(
        <FrappUi>
          {frappStackScreenLayout({
            route: { name: "event-new" },
            navigation: { ...navigation, isFocused: () => false },
            children: <Form />,
          })}
        </FrappUi>,
      );
    });
    const leave = vi.fn();
    act(() => landed(leave));
    expect(leave).not.toHaveBeenCalled();
  });

  it("clears when the member leaves the screen", async () => {
    await mount(frappTabScreenLayout);
    control.throws = false;
    await act(async () => blur?.());
    expect(screenText(tree!)).not.toContain(FRAPP_ERROR_WORDS.broke);
  });
});

describe("the new Frapp's layout failing on the phone", () => {
  beforeEach(() => vi.clearAllMocks());

  it("draws the broken card in place of the layout, and reports it", async () => {
    let tree: ReactTestRenderer | undefined;
    const retry = vi.fn();
    await act(async () => {
      tree = create(
        <FrappLayoutError error={new Error("boom")} retry={retry} />,
      );
    });
    const drawn = screenText(tree!);
    expect(drawn).toContain(FRAPP_ERROR_WORDS.broke);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
  });
});

describe("the new Frapp's not-found screen on the phone", () => {
  beforeEach(() => vi.clearAllMocks());

  it("says so in one line and goes to Chat", async () => {
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(
        <FrappUi>
          <NotFoundScreen />
        </FrappUi>,
      );
    });
    const drawn = screenText(tree!);
    expect(drawn).toContain(NOT_FOUND_WORDS.phoneTitle);
    expect(drawn).toContain(NOT_FOUND_WORDS.phoneLine);
    const go = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === NOT_FOUND_WORDS.phoneGoHome,
    );
    await act(async () => go.props.onPress());
    expect(vi.mocked(useRouter)().dismissTo).toHaveBeenCalledWith(HOME_PATH);
    act(() => tree!.unmount());
  });
});
