/** @vitest-environment jsdom */
import { act } from "react";
import { create } from "react-test-renderer";
import { usePathname, useRouter } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ destination: "tabs" as string }));
vi.mock("./use-auth-gate", () => ({
  useAuthGateDestination: () => gate.destination,
}));

import { useOnboardingRedirect } from "./use-onboarding-redirect";

function Probe() {
  useOnboardingRedirect();
  return null;
}

function visit(path: string): void {
  vi.mocked(usePathname).mockReturnValue(path);
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<Probe />);
  });
  act(() => tree.unmount());
}

/**
 * The root's walk onto what an account owes, for whoever is in the app. Which
 * screens before the app may stand is `auth-layout.spec.tsx`'s.
 */
describe("useOnboardingRedirect", () => {
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["join", "/join"],
    ["terms", "/terms"],
    ["welcome", "/welcome"],
  ])("walks %s off the app to %s", (destination, to) => {
    gate.destination = destination;
    visit("/channel");
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(to);
  });

  it.each(["hold", "sign-in", "tabs"])("leaves %s where it is", (answer) => {
    gate.destination = answer;
    visit("/channel");
    expect(router.replace).not.toHaveBeenCalled();
  });

  // Two walks at once took whoever signed in from a council's scan off it.
  it.each([
    "/sign-in",
    "/council-check-in",
    "/found",
    "/chapters",
    "/terms",
    "/join",
    "/welcome",
  ])("leaves %s to the screens before the app", (path) => {
    for (const answer of ["join", "terms", "welcome"]) {
      gate.destination = answer;
      visit(path);
    }
    expect(router.replace).not.toHaveBeenCalled();
  });
});
