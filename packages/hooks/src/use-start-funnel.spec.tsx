import { StrictMode, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  startFailureOf,
  useStartFunnel,
  useStartStepFailed,
  useStartStepReached,
  type RecordStartStep,
} from "./use-start-funnel";
import { createHookWrapper } from "./test-utils";

/** #8874. The start funnel, shared by web and the phone. */

function renderRecorder(
  POST: ReturnType<typeof vi.fn>,
  initialProps: { enabled: boolean } = { enabled: true },
) {
  return renderHook(
    ({ enabled }) => useStartFunnel({ app: "mobile", enabled }),
    { initialProps, wrapper: createHookWrapper({ client: { POST } }) },
  );
}

/** A `record` that says it sent everything. */
const recorder = () => vi.fn<RecordStartStep>(() => true);
const inputs = (record: ReturnType<typeof recorder>) =>
  record.mock.calls.map(([input]) => input);

describe("useStartFunnel", () => {
  it("posts the step's event with no chapter, kept alive past the page", () => {
    const POST = vi.fn().mockResolvedValue({});
    const { result } = renderRecorder(POST);

    expect(
      result.current({
        step: "choose-way-in",
        outcome: "finished",
        way: "start-chapter",
        has_chapter: false,
      }),
    ).toBe(true);

    expect(POST).toHaveBeenCalledTimes(1);
    expect(POST).toHaveBeenCalledWith("/v1/analytics/events", {
      body: {
        name: "start-choose-way-in",
        app: "mobile",
        properties: {
          outcome: "finished",
          way: "start-chapter",
          has_chapter: false,
        },
      },
      keepalive: true,
    });
  });

  it("sends nothing while it isn't enabled, and says so", () => {
    const POST = vi.fn().mockResolvedValue({});
    const { result } = renderRecorder(POST, { enabled: false });
    expect(result.current({ step: "find-chapter", outcome: "reached" })).toBe(
      false,
    );
    expect(POST).not.toHaveBeenCalled();
  });

  it("sends nothing on a screen drawn without the client", () => {
    const { result } = renderHook(() =>
      useStartFunnel({ app: "web", enabled: true }),
    );
    expect(result.current({ step: "find-chapter", outcome: "reached" })).toBe(
      false,
    );
  });

  it("never throws on a failed post", async () => {
    const POST = vi.fn().mockRejectedValue(new Error("offline"));
    const { result } = renderRecorder(POST);
    expect(() =>
      result.current({ step: "open-chapter", outcome: "reached" }),
    ).not.toThrow();
    await Promise.resolve();
  });

  it("keeps one function across renders", () => {
    const POST = vi.fn().mockResolvedValue({});
    const { result, rerender } = renderRecorder(POST);
    const first = result.current;
    rerender({ enabled: true });
    expect(result.current).toBe(first);
  });
});

describe("useStartStepReached", () => {
  type At = Parameters<typeof useStartStepReached>[1];
  const renderReached = (
    record: RecordStartStep,
    initialProps: { at: At; inFront?: boolean; record?: RecordStartStep },
    wrapper?: ({ children }: { children: ReactNode }) => ReactNode,
  ) =>
    renderHook(
      (props: typeof initialProps) =>
        useStartStepReached(props.record ?? record, props.at, props.inFront),
      { initialProps, wrapper },
    );

  it("records a step once, whatever renders or refetches after", () => {
    const record = recorder();
    const { rerender } = renderReached(record, {
      at: { step: "choose-way-in", has_chapter: false },
    });
    rerender({ at: { step: "choose-way-in", has_chapter: false } });
    // A refetch that answers differently is the same arrival.
    rerender({ at: { step: "choose-way-in", has_chapter: true } });
    // So is one that leaves the step unknown for a moment.
    rerender({ at: null });
    rerender({ at: { step: "choose-way-in", has_chapter: true } });
    expect(inputs(record)).toEqual([
      { step: "choose-way-in", outcome: "reached", has_chapter: false },
    ]);
  });

  it("records once under StrictMode's second effect", () => {
    const record = recorder();
    renderReached(record, { at: { step: "find-chapter" } }, ({ children }) => (
      <StrictMode>{children}</StrictMode>
    ));
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("waits while the step isn't known", () => {
    const record = recorder();
    const { rerender } = renderReached(record, { at: null });
    expect(record).not.toHaveBeenCalled();
    rerender({ at: { step: "verify-school" } });
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("counts coming back to a step again", () => {
    const record = recorder();
    const { rerender } = renderReached(record, {
      at: { step: "find-chapter" },
    });
    rerender({ at: { step: "describe-chapter" } });
    rerender({ at: { step: "find-chapter" } });
    expect(inputs(record).map(({ step }) => step)).toEqual([
      "find-chapter",
      "describe-chapter",
      "find-chapter",
    ]);
  });

  it("counts a screen that comes back in front again", () => {
    const record = recorder();
    const at = { step: "choose-way-in" } as const;
    const { rerender } = renderReached(record, { at, inFront: true });
    rerender({ at, inFront: false });
    expect(record).toHaveBeenCalledTimes(1);
    rerender({ at, inFront: true });
    expect(record).toHaveBeenCalledTimes(2);
  });

  it("counts the arrival once recording starts, not before", () => {
    const off = vi.fn<RecordStartStep>(() => false);
    const on = recorder();
    const at = { step: "find-chapter" } as const;
    const { rerender } = renderReached(off, { at });
    rerender({ at, record: on });
    rerender({ at, record: on });
    expect(on).toHaveBeenCalledTimes(1);
  });
});

describe("useStartStepFailed", () => {
  it("records each error once, and the next failure again", () => {
    const record = recorder();
    const first = { statusCode: 503 };
    const second = { statusCode: 429 };
    const { rerender } = renderHook(
      ({ error }: { error: unknown }) =>
        useStartStepFailed(record, "find-chapter", error, false),
      { initialProps: { error: null as unknown } },
    );
    expect(record).not.toHaveBeenCalled();
    rerender({ error: first });
    rerender({ error: first });
    rerender({ error: null });
    rerender({ error: second });
    expect(inputs(record)).toEqual([
      { step: "find-chapter", outcome: "failed", reason: "server" },
      { step: "find-chapter", outcome: "failed", reason: "rate_limited" },
    ]);
  });
});

describe("startFailureOf", () => {
  it("reads an API error's code before its status, and no message", () => {
    expect(
      startFailureOf(
        {
          statusCode: 409,
          code: "chapter.already_on_frapp",
          message: "Kappa Tau Gamma is on Frapp",
        },
        false,
      ),
    ).toBe("already_on_frapp");
    expect(startFailureOf(new TypeError("Failed to fetch"), true)).toBe(
      "offline",
    );
  });
});
