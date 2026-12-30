/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { NICKNAME_COPY } from "@repo/validation";

const PATCH = vi.hoisted(() => vi.fn());
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => "c1",
  useFrappClient: () => ({
    GET: async () => ({ data: { nickname: null, enabled: true } }),
    PATCH,
  }),
}));

import { useOwnNicknameRow } from "./use-nickname";

const open = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  const { result } = renderHook(() => useOwnNicknameRow(), { wrapper });
  await waitFor(() => expect(result.current.shown).toBe(true));
  return result;
};

describe("useOwnNicknameRow", () => {
  beforeEach(() => PATCH.mockReset());

  it("saves what was typed, tidied", async () => {
    PATCH.mockResolvedValue({ data: { nickname: "Mayk", enabled: true } });
    const row = await open();
    let answer: unknown;
    await act(async () => {
      answer = await row.current.save("  Mayk ");
    });
    expect(answer).toEqual({ problem: null, saved: true });
    expect(PATCH.mock.lastCall![1]).toEqual({ body: { nickname: "Mayk" } });
  });

  it("rejects with what the API refused, for the form to say", async () => {
    const error = { statusCode: 400, message: NICKNAME_COPY.taken };
    PATCH.mockResolvedValue({ error });
    const row = await open();
    await act(async () => {
      await expect(row.current.save("Devin")).rejects.toBe(error);
    });
  });

  it("sends nothing for a nickname the rule refuses", async () => {
    const row = await open();
    let answer: unknown;
    await act(async () => {
      answer = await row.current.save("see frapp.live");
    });
    expect(answer).toEqual({ problem: NICKNAME_COPY.link, saved: false });
    expect(PATCH).not.toHaveBeenCalled();
  });
});
