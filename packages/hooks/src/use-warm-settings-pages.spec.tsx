import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import {
  useWarmSettingsOnOpen,
  useWarmSettingsPages,
} from "./use-warm-settings-pages";

/** Settings opened on Semester, with the space's own read answering later. */
function open() {
  let answer!: (kind: string) => void;
  const space = new Promise((resolve) => {
    answer = (kind) =>
      resolve({
        data: { id: "space-1", kind },
        response: { ok: true, status: 200 },
      });
  });
  const GET = vi.fn((path: string) =>
    path === "/v1/chapters/current"
      ? space
      : Promise.resolve({ data: [], response: { ok: true, status: 200 } }),
  );
  renderHook(
    () => {
      const warm = useWarmSettingsPages({
        permissions: ["*"],
        platform: "web",
        aiAvailable: false,
        council: false,
        newSettings: true,
      });
      useWarmSettingsOnOpen(warm, ["semester"]);
    },
    { wrapper: createHookWrapper({ client: { GET }, chapterId: "space-1" }) },
  );
  const asked = () => GET.mock.calls.map(([path]) => path);
  return { answer, asked };
}

describe("useWarmSettingsPages", () => {
  it("asks for nothing until the space's kind is known (#9215)", async () => {
    const { answer, asked } = open();
    await act(async () => {});
    expect(asked()).toEqual(["/v1/chapters/current"]);

    await act(async () => answer("chapter"));
    await waitFor(() => expect(asked()).toContain("/v1/semesters"));
  });
});
