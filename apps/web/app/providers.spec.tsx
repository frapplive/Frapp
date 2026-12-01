import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  memberHashHue,
  useMemberAvatarPaint,
  type MemberAvatarPaint,
} from "@repo/hooks";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";

// Each provider has its own spec; here they only have to pass children on.
const { passThrough } = vi.hoisted(() => ({
  passThrough: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/providers/query-provider", () => ({
  QueryProvider: passThrough,
}));
vi.mock("@/lib/providers/frapp-client-provider", () => ({
  FrappProvider: passThrough,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  NetworkProvider: passThrough,
}));
vi.mock("@/lib/providers/analytics-provider", () => ({
  AnalyticsProvider: passThrough,
}));
vi.mock("@/lib/providers/observability-identity-provider", () => ({
  ObservabilityIdentityProvider: passThrough,
}));

import { AppProviders } from "./providers";

describe("AppProviders mounts the legacy avatar paint (#6515)", () => {
  it("tints a member's initials as the legacy theme does: the hue at 14% over the card", () => {
    // `@repo/hooks` picks the hue and reads no theme, so without this mount
    // every initials avatar on web would draw on no fill.
    let paint: MemberAvatarPaint | null = null;
    function Probe() {
      paint = useMemberAvatarPaint();
      return null;
    }
    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );
    // A role color paints the avatar as it paints the name (#3860).
    expect(paint!("user-1", "#F2994A")).toEqual({
      fill: "#3D2E2A",
      text: "#F2994A",
    });
    // No role color: the member's stable hashed hue, painted the same way.
    const hashed = memberHashHue("user-1");
    expect(paint!("user-1", null)).toEqual(memberAvatarTint(hashed));
  });
});
