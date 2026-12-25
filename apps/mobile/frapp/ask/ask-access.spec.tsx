import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskAccess } from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";

const state = vi.hoisted(() => ({ access: "yes" as AskAccess }));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: state.access }),
}));

import { useMayAsk } from "./ask-access";

let tree: ReactTestRenderer | null = null;
let seen: AskAccess | null = null;
function Probe() {
  seen = useMayAsk();
  return null;
}
const draw = () => {
  act(() => {
    tree = create(<Probe />);
  });
  return seen;
};

/** Who has Frapp Intelligence on the phone, for every way into it (#7366). */
describe("useMayAsk", () => {
  beforeEach(() => {
    state.access = "yes";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
    rolePreviewStore.stop();
  });

  it("is the server's answer", () => {
    expect(draw()).toBe("yes");
    state.access = "unknown";
    expect(draw()).toBe("unknown");
  });

  it("is no while an officer views the chapter as a role, and the member's own again after (#7552)", () => {
    draw();
    act(() =>
      rolePreviewStore.start({
        chapterId: "ch-1",
        roleId: "r1",
        roleName: "Social chair",
        permissions: ["ai:use"],
        returnTo: "/settings-page?page=roles",
      }),
    );
    expect(seen).toBe("no");
    act(() => rolePreviewStore.stop());
    expect(seen).toBe("yes");
  });
});
