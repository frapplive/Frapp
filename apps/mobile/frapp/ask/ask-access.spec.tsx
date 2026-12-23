import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadsState } from "@repo/hooks/first-try";
import type { AskAccess } from "@repo/validation";
import { rolePreviewStore } from "@/lib/role-preview-store";

const state = vi.hoisted(() => ({
  access: "yes" as AskAccess,
  reads: "in" as ReadsState,
}));
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: state.access, askReads: state.reads }),
}));

import { useMayAsk, useMayAskReads } from "./ask-access";

let tree: ReactTestRenderer | null = null;
const seen: { access?: AskAccess; reads?: ReadsState } = {};
function Probe() {
  Object.assign(seen, { access: useMayAsk(), reads: useMayAskReads() });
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
    state.reads = "in";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
    rolePreviewStore.stop();
  });

  it("is the server's answer, and where its reads stand", () => {
    expect(draw()).toEqual({ access: "yes", reads: "in" });
    state.access = "unknown";
    state.reads = "coming";
    expect(draw()).toEqual({ access: "unknown", reads: "coming" });
  });

  it("is no while an officer views the chapter as a role, and the member's own again after (#7552)", () => {
    state.reads = "coming";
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
    // Settled at once, so the row's place in the chat list closes up.
    expect(seen).toEqual({ access: "no", reads: "in" });
    act(() => rolePreviewStore.stop());
    expect(seen).toEqual({ access: "yes", reads: "coming" });
  });
});
