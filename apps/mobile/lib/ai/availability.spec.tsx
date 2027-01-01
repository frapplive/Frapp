/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The phone's bindings pass its read of the open tenant into the shared
 * answer (`@repo/hooks` `use-ai-surfaces.ts`, tested there).
 */
const calls = vi.hoisted(() => ({
  surfaces: [] as unknown[],
  mayAct: [] as unknown[],
  actions: [] as unknown[],
}));
const tenant = vi.hoisted(() => ({ council: false }));
vi.mock("@repo/hooks/tenant-kind", () => ({
  useIsCouncil: () => tenant.council,
}));
vi.mock("@repo/hooks", () => ({
  useAiSurfaces: (input: unknown) => {
    calls.surfaces.push(input);
    return { ask: true };
  },
  useMayAct: (input: unknown) => {
    calls.mayAct.push(input);
    return true;
  },
  useActActions: (input: unknown) => {
    calls.actions.push(input);
    return ["task"];
  },
}));

import { useActActions, useAiSurfaces, useMayAct } from "./availability";

function render(hook: () => unknown) {
  function Probe() {
    hook();
    return null;
  }
  act(() => {
    create(<Probe />);
  });
}

beforeEach(() => {
  calls.surfaces = [];
  calls.mayAct = [];
  calls.actions = [];
  tenant.council = false;
});

describe("the phone's AI availability", () => {
  it("says whether the open tenant is a council", () => {
    render(() => useAiSurfaces());
    tenant.council = true;
    render(() => useAiSurfaces());
    expect(calls.surfaces).toEqual([{ council: false }, { council: true }]);
  });

  it("passes the same to useMayAct and useActActions, with whether Ask is open", () => {
    tenant.council = true;
    render(() => useMayAct());
    render(() => useActActions({ enabled: false }));
    render(() => useActActions());
    expect(calls.mayAct).toEqual([{ council: true }]);
    expect(calls.actions).toEqual([
      { council: true, enabled: false },
      { council: true },
    ]);
  });
});
