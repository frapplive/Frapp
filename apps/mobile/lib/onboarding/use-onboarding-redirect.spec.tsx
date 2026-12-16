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
 * The root's walk onto join and the Terms prompt spares the founder's path
 * (`/x/found`, Cutover 4.4, #6562) as it spares today's `/create-chapter`:
 * founding flips the membership count mid-flow, and Open <chapter> is the
 * Terms acceptance.
 */
describe("useOnboardingRedirect and the new Frapp's founding", () => {
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["join", "/x/found"],
    ["terms", "/x/found"],
    ["join", "/create-chapter"],
    ["terms", "/create-chapter"],
    ["join", "/x/chapters"],
    ["join", "/chapter-picker"],
    // The new Terms prompt (#6564): `/terms` hands to it, so no loop.
    ["terms", "/x/terms"],
  ])("leaves %s alone on %s", (destination, path) => {
    gate.destination = destination;
    visit(path);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    ["join", "/x/channel", "/join"],
    ["terms", "/x/chapters", "/terms"],
    ["terms", "/x/channel", "/terms"],
  ])("still walks %s off %s to %s", (destination, path, to) => {
    gate.destination = destination;
    visit(path);
    expect(router.replace).toHaveBeenCalledWith(to);
  });
});
