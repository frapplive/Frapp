import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAiConsentPrompt } from "./ai-consent-prompt";
import type { AiConsentState } from "./use-ai";

const standing = (answer: string | null) =>
  ({ answer }) as unknown as AiConsentState;

describe("useAiConsentPrompt", () => {
  it("lets a member who has it on through at once, and a server without AI not at all", async () => {
    const on = renderHook(() =>
      useAiConsentPrompt(async () => standing("yes")),
    );
    await expect(on.result.current.ensureConsent()).resolves.toBe(true);
    expect(on.result.current.asking).toBe(false);

    const none = renderHook(() => useAiConsentPrompt(async () => null));
    await expect(none.result.current.ensureConsent()).resolves.toBe(false);
  });

  it("asks anyone else, and settles with their answer", async () => {
    const { result } = renderHook(() =>
      useAiConsentPrompt(async () => standing(null)),
    );
    let answered!: Promise<boolean>;
    await act(async () => {
      answered = result.current.ensureConsent();
    });
    expect(result.current.asking).toBe(true);
    act(() => result.current.answer(true));
    await expect(answered).resolves.toBe(true);
    expect(result.current.asking).toBe(false);
  });

  it("answers an earlier ask No when a second comes, and when the screen goes away", async () => {
    const { result, unmount } = renderHook(() =>
      useAiConsentPrompt(async () => standing("no")),
    );
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      first = result.current.ensureConsent();
    });
    await act(async () => {
      second = result.current.ensureConsent();
    });
    await expect(first).resolves.toBe(false);
    unmount();
    await expect(second).resolves.toBe(false);
  });

  it("rejects when the standing can't be read", async () => {
    const { result } = renderHook(() =>
      useAiConsentPrompt(async () => {
        throw new Error("offline");
      }),
    );
    await expect(result.current.ensureConsent()).rejects.toThrow("offline");
  });
});
