import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  DELETE: vi.fn(),
}));
const capture = vi.hoisted(() => vi.fn());
vi.mock("./use-frapp-client", () => ({ useFrappClient: () => api }));
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: capture,
}));

import {
  useAlumniEmail,
  useAlumniEmailForm,
  useRemoveAlumniEmail,
} from "./use-alumni-email";

const onSaved = vi.fn();
const sayFailed = vi.fn();

function draw() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderHook(
    () => ({
      saved: useAlumniEmail(),
      form: useAlumniEmailForm({ onSaved, sayFailed }),
      remove: useRemoveAlumniEmail(),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

const refusal = (code: string, message: string) => ({
  error: { statusCode: 400, code, message },
});
const sent = {
  data: {
    email: "ana@example.com",
    expires_at: "2027-01-01T00:00:00Z",
    resend_after_seconds: 60,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  api.GET.mockResolvedValue({ data: { id: "u1", alumni_email: null } });
});

describe("the email for after graduation (#8922)", () => {
  async function toCode() {
    const view = draw();
    await waitFor(() => expect(view.result.current.saved.status).toBe("ready"));
    api.POST.mockResolvedValueOnce(sent);
    act(() => view.result.current.form.setEmail(" ana@example.com "));
    await act(async () => view.result.current.form.main.press());
    return view;
  }

  it("sends a code to the address, checks it, and shows the address at once", async () => {
    const { result } = await toCode();
    expect(api.POST).toHaveBeenCalledWith("/v1/users/me/alumni-email", {
      body: { email: "ana@example.com" },
    });
    expect(result.current.form.sentTo).toBe("ana@example.com");
    expect(result.current.form.wait).toBe(60);
    expect(result.current.form.main.unmet).toBe("Code needed");

    api.GET.mockResolvedValue({
      data: { id: "u1", alumni_email: "ana@example.com" },
    });
    api.POST.mockResolvedValueOnce({
      data: { alumni_email: "ana@example.com" },
    });
    act(() => result.current.form.setCode("123456"));
    await act(async () => result.current.form.check("123456"));
    expect(onSaved).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(result.current.saved.email).toBe("ana@example.com"),
    );
    // What happened is recorded, never the address.
    expect(capture.mock.calls).toEqual([
      ["alumni-email", { action: "send", ok: true }],
      ["alumni-email", { action: "confirm", ok: true }],
    ]);
  });

  it("says a wrong code on the boxes and clears them", async () => {
    const { result } = await toCode();
    api.POST.mockResolvedValueOnce(
      refusal("alumni_email.code.wrong", "That code isn't right."),
    );
    act(() => result.current.form.setCode("000000"));
    await act(async () => result.current.form.check("000000"));
    expect(result.current.form.error).toBe("That code isn't right.");
    expect(result.current.form.code).toBe("");
    expect(onSaved).not.toHaveBeenCalled();
    expect(sayFailed).not.toHaveBeenCalled();
  });

  it("keeps the digits when the connection dropped, and says so in a toast", async () => {
    const { result } = await toCode();
    api.POST.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    act(() => result.current.form.setCode("123456"));
    await act(async () => result.current.form.check("123456"));
    expect(result.current.form.code).toBe("123456");
    expect(sayFailed).toHaveBeenCalledWith(
      expect.stringMatching(/^Couldn't check the code/),
    );
  });

  it("refuses what isn't an address without asking the server", async () => {
    const { result } = draw();
    expect(result.current.form.main.unmet).toBe("Email needed");
    for (const wrong of ["ana", "ana@gmail", "x@privaterelay.appleid.com"]) {
      act(() => result.current.form.setEmail(wrong));
      expect(result.current.form.error).toBeNull();
      await act(async () => result.current.form.main.press());
      expect(result.current.form.error).toBe(
        "Enter an email address you can open.",
      );
    }
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("says a body the server refused on the field", async () => {
    const { result } = draw();
    api.POST.mockResolvedValueOnce(
      refusal("request.validation_failed", "email must be an email"),
    );
    act(() => result.current.form.setEmail("ana@example.com"));
    await act(async () => result.current.form.main.press());
    expect(result.current.form.error).toBe(
      "Enter an email address you can open.",
    );
    expect(sayFailed).not.toHaveBeenCalled();
  });

  it("holds another address to the wait the last code began", async () => {
    const { result } = await toCode();
    act(() => result.current.form.useAnother());
    act(() => result.current.form.setEmail("ben@example.com"));
    expect(result.current.form.main.unmet).toBe("Wait to resend");
    await act(async () => result.current.form.main.press());
    expect(api.POST).toHaveBeenCalledOnce();
  });

  it("removes it", async () => {
    api.GET.mockResolvedValue({
      data: { id: "u1", alumni_email: "ana@example.com" },
    });
    const { result } = draw();
    await waitFor(() =>
      expect(result.current.saved.email).toBe("ana@example.com"),
    );
    api.GET.mockResolvedValue({ data: { id: "u1", alumni_email: null } });
    api.DELETE.mockResolvedValue({ data: { alumni_email: null } });
    await act(async () => result.current.remove.mutateAsync());
    await waitFor(() => expect(result.current.saved.email).toBeNull());
    expect(capture).toHaveBeenCalledWith("alumni-email", {
      action: "remove",
      ok: true,
    });
  });
});
