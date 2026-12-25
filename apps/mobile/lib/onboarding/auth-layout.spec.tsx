/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { router, usePathname } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The `(auth)` layout's routing: who may stand on which of the screens before
 * the app, and what their frame does meanwhile, by what the auth gate answers.
 * What the frame then draws is `start-layout.spec.tsx`'s. Tested here because
 * a spec under `app/` ships as a route module.
 */

const gate = vi.hoisted(() => ({
  destination: "tabs" as string,
  chooses: false,
}));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.destination,
  useChoosesChapter: () => gate.chooses,
}));
const frame = vi.hoisted(() => ({
  mounts: 0,
  props: {} as { screen?: string; to?: string | null; opens?: boolean },
  onGoes: undefined as (() => void) | undefined,
}));
vi.mock("@/frapp/start/start-layout", async () => {
  const { useEffect } = await import("react");
  return {
    StartLayout: ({
      screen = "shown",
      to = null,
      opens = false,
      onGoes,
    }: typeof frame.props & { onGoes?: () => void }) => {
      frame.props = { screen, to, opens };
      frame.onGoes = onGoes;
      useEffect(() => {
        frame.mounts += 1;
      }, []);
      return null;
    },
  };
});
const launch = vi.hoisted(() => ({ launchFromSignIn: vi.fn() }));
vi.mock("@/lib/chat/last-channel", () => launch);

import {
  forgetScans,
  peekScanReturn,
  returnToScan,
} from "@/frapp/council/kept-scan";
import AuthLayout, { unstable_settings } from "@/app/(auth)/_layout";
import {
  clearPendingLink,
  rememberPendingLink,
} from "@/lib/links/pending-link";
import { landingThenPath } from "@/frapp/shell/land-in-app";

describe("(auth) layout", () => {
  let tree: ReactTestRenderer | undefined;

  /** Opens `path` with the gate's first answer, then hears the rest of them. */
  function visit(path: string, ...answers: string[]) {
    vi.mocked(usePathname).mockReturnValue(path);
    for (const answer of answers) {
      gate.destination = answer;
      act(() => {
        if (tree) tree.update(<AuthLayout />);
        else tree = create(<AuthLayout />);
      });
    }
    return frame.props;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    frame.mounts = 0;
    gate.chooses = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    clearPendingLink();
  });

  it("anchors on sign-in, so backing out of a deep link lands there", () => {
    expect(unstable_settings).toEqual({ anchor: "sign-in" });
  });

  describe("who may stand where", () => {
    it.each(["/sign-in", "/join", "/terms", "/welcome", "/found"])(
      "a signed-out phone stands on %s",
      (path) => {
        expect(visit(path, "sign-in")).toMatchObject({
          screen: "shown",
          to: null,
        });
      },
    );

    it.each([
      ["join", "/join", null],
      ["join", "/found", null],
      ["join", "/chapters", null],
      ["join", "/welcome", "/join"],
      ["join", "/terms", "/join"],
      ["join", "/sign-in", "/join"],
      // A member who owes the Terms.
      ["terms", "/terms", null],
      ["terms", "/found", null],
      ["terms", "/chapters", "/terms"],
      ["terms", "/join", "/terms"],
      ["terms", "/sign-in", "/terms"],
      // One who hasn't finished joining.
      ["welcome", "/join", null],
      ["welcome", "/welcome", null],
      ["welcome", "/sign-in", "/welcome"],
      ["welcome", "/chapters", "/welcome"],
      // One who is in.
      ["tabs", "/join", null],
      ["tabs", "/welcome", null],
      ["tabs", "/found", null],
      ["tabs", "/chapters", null],
      ["tabs", "/sign-in", "/chat"],
      ["tabs", "/terms", "/chat"],
    ])("%s: %s goes to %s", (answer, path, to) => {
      expect(visit(path, answer).to).toBe(to);
    });

    it("an account in several chapters says which first (#6562)", () => {
      gate.chooses = true;
      expect(visit("/sign-in", "tabs").to).toBe("/chapters");
      expect(visit("/chapters", "tabs").to).toBeNull();
      expect(visit("/join", "tabs").to).toBeNull();
    });
  });

  describe("a council's scan (#8909)", () => {
    const SCAN = "/council-check-in?council=e1&t=code";

    afterEach(forgetScans);

    it.each(["hold", "sign-in", "join", "terms", "welcome", "tabs"])(
      "stands while the gate says %s",
      (answer) => {
        expect(visit("/council-check-in", answer)).toEqual({
          screen: "shown",
          to: null,
          opens: false,
        });
      },
    );

    it.each(["join", "terms", "welcome", "tabs"])(
      "gets back whoever signed in from it, before %s",
      (answer) => {
        returnToScan(SCAN);
        visit("/sign-in", "sign-in", "hold");
        expect(router.dismissTo).not.toHaveBeenCalled();
        expect(visit("/sign-in", answer)).toMatchObject({
          screen: "away",
          to: null,
        });
        expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(SCAN);
        expect(frame.onGoes).toBeUndefined();
        expect(peekScanReturn()).toBe(SCAN);

        visit("/council-check-in", answer);
        expect(peekScanReturn()).toBeNull();
        // The scan is in the history under sign-in, which goes with the frame.
        expect(frame.mounts).toBe(1);
      },
    );
  });

  describe("what shows meanwhile", () => {
    it("covers the screen on a phone that opened signed in, so sign-in never flashes by", () => {
      expect(visit("/sign-in", "hold").screen).toBe("covered");
      expect(visit("/sign-in", "tabs")).toEqual({
        screen: "covered",
        to: "/chat",
        opens: false,
      });
      expect(frame.onGoes).toBeUndefined();
    });

    it("keeps the house, with its words away, for someone who signs in at it", () => {
      expect(visit("/sign-in", "sign-in", "hold")).toMatchObject({
        screen: "away",
        to: null,
      });
      expect(visit("/sign-in", "welcome")).toEqual({
        screen: "away",
        to: "/welcome",
        opens: false,
      });
    });

    // Unmounting drops the route and its params, and with them the invite
    // someone signs in on (#8621), and starts the walk over.
    it.each([
      ["/join", "join"],
      ["/found", "join"],
      ["/chapters", "tabs"],
      ["/sign-in", "tabs"],
    ])("never unmounts %s through a sign-in on it", (path, answer) => {
      visit(path, "sign-in", "hold", answer);
      expect(frame.mounts).toBe(1);
    });
  });

  describe("signing back in", () => {
    it("opens the door onto the app, and lands in the chapter's channel", () => {
      expect(visit("/sign-in", "sign-in", "hold", "tabs")).toEqual({
        screen: "away",
        to: "/chat",
        opens: true,
      });
      expect(frame.onGoes).toBe(launch.launchFromSignIn);
      // The frame says when: the house may stand for seconds yet.
      expect(launch.launchFromSignIn).not.toHaveBeenCalled();
    });

    it("opens no door for an account that still has to say which chapter", () => {
      gate.chooses = true;
      expect(visit("/sign-in", "sign-in", "tabs")).toEqual({
        screen: "away",
        to: "/chapters",
        opens: false,
      });
      expect(frame.onGoes).toBeUndefined();
    });

    it("lands in the channel after the Terms too, with no second door", () => {
      visit("/sign-in", "sign-in", "terms");
      expect(visit("/terms", "terms", "tabs")).toMatchObject({
        to: "/chat",
        opens: false,
      });
      expect(frame.onGoes).toBe(launch.launchFromSignIn);
    });

    it("opens onto the link they signed in for (#4767, #6050)", () => {
      rememberPendingLink("/event?id=event-1");
      expect(visit("/sign-in", "sign-in", "tabs")).toMatchObject({
        to: landingThenPath("/event?id=event-1"),
        opens: true,
      });
      expect(frame.onGoes).toBeUndefined();
    });
  });
});
