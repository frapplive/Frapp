import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PUT: vi.fn(),
}));
const capture = vi.hoisted(() => vi.fn());
vi.mock("./use-frapp-client", () => ({ useFrappClient: () => api }));
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: capture,
}));

import {
  contactEmailRows,
  useContactEmailForm,
  useContactEmails,
  usePreferContactEmail,
  useRemoveContactEmail,
} from "./use-contact-email";

const onSaved = vi.fn();
const sayFailed = vi.fn();

function draw() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = renderHook(
    () => ({
      saved: useContactEmails(),
      form: useContactEmailForm({ onSaved, sayFailed }),
      prefer: usePreferContactEmail(),
      remove: useRemoveContactEmail(),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { ...view, client };
}

const SIGN_IN = "ana@school.edu";
const me = (contact_emails: string[] = [], contact_email?: string) => ({
  id: "u1",
  email: SIGN_IN,
  contact_emails,
  contact_email: contact_email ?? null,
});
const shown = (rows: { title: string; preferred: boolean }[]) =>
  rows.map((row) => `${row.title}${row.preferred ? " *" : ""}`);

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
  api.GET.mockResolvedValue({ data: me() });
});

describe("your contact emails (#8944)", () => {
  async function toCode() {
    const view = draw();
    await waitFor(() => expect(view.result.current.saved.status).toBe("ready"));
    api.POST.mockResolvedValueOnce(sent);
    act(() => view.result.current.form.setEmail(" ana@example.com "));
    await act(async () => view.result.current.form.main.press());
    return view;
  }

  it("sends a code to the address, checks it, and lists the address at once", async () => {
    const { result } = await toCode();
    expect(api.POST).toHaveBeenCalledWith("/v1/users/me/contact-emails", {
      body: { email: "ana@example.com" },
    });
    expect(result.current.form.sentTo).toBe("ana@example.com");
    expect(result.current.form.wait).toBe(60);
    expect(result.current.form.main.unmet).toBe("Code needed");

    const after = me(["ana@example.com"]);
    api.GET.mockResolvedValue({ data: after });
    api.POST.mockResolvedValueOnce({ data: after });
    act(() => result.current.form.setCode("123456"));
    await act(async () => result.current.form.check("123456"));
    expect(onSaved).toHaveBeenCalledOnce();
    await waitFor(() =>
      // Added, not preferred: that is theirs to pick.
      expect(shown(result.current.saved.rows)).toEqual([
        `${SIGN_IN} *`,
        "ana@example.com",
      ]),
    );
    // What happened is recorded, never the address.
    expect(capture.mock.calls).toEqual([
      ["contact-email", { action: "send", ok: true }],
      ["contact-email", { action: "confirm", ok: true }],
    ]);
  });

  it("says a wrong code on the boxes and clears them", async () => {
    const { result } = await toCode();
    api.POST.mockResolvedValueOnce(
      refusal("contact_email.code.wrong", "That code isn't right."),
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
      expect.any(Function),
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

  it("lets the next address go straight after one is added", async () => {
    const { result } = await toCode();
    api.POST.mockResolvedValueOnce({ data: me(["ana@example.com"]) });
    await act(async () => result.current.form.check("123456"));
    act(() => result.current.form.reset());
    act(() => result.current.form.setEmail("ben@example.com"));
    expect(result.current.form.wait).toBe(0);
    expect(result.current.form.main.unmet).toBeNull();
  });

  it("reads the chapter's lists again, which show the address", async () => {
    const { result, client } = draw();
    await waitFor(() => expect(result.current.saved.status).toBe("ready"));
    client.setQueryData(["members", "c1"], []);
    api.PUT.mockResolvedValue({ data: me() });
    await act(async () => result.current.prefer.mutateAsync(SIGN_IN));
    expect(client.getQueryState(["members", "c1"])?.isInvalidated).toBe(true);
  });

  it("never puts one account's emails on another's row", async () => {
    const { result, client } = draw();
    await waitFor(() => expect(result.current.saved.status).toBe("ready"));
    const next = { ...me(), id: "u2", email: "ben@school.edu" };
    api.GET.mockResolvedValue({ data: next });
    api.PUT.mockImplementation(async () => {
      client.setQueryData(["user", "me"], next);
      return { data: me(["ana@example.com"], "ana@example.com") };
    });
    await act(async () => result.current.prefer.mutateAsync("ana@example.com"));
    expect(client.getQueryData(["user", "me"])).toEqual(next);
  });

  it("prefers one, then removes it, and the sign-in email is preferred again", async () => {
    api.GET.mockResolvedValue({ data: me(["ana@example.com"]) });
    const { result } = draw();
    await waitFor(() => expect(result.current.saved.rows).toHaveLength(2));
    // The sign-in email can't be removed, and what's preferred can't be again.
    expect(result.current.saved.rows).toMatchObject([
      { canPrefer: false, canRemove: false },
      { canPrefer: true, canRemove: true },
    ]);

    const chosen = me(["ana@example.com"], "ana@example.com");
    api.GET.mockResolvedValue({ data: chosen });
    api.PUT.mockResolvedValue({ data: chosen });
    await act(async () => result.current.prefer.mutateAsync("ana@example.com"));
    expect(api.PUT).toHaveBeenCalledWith(
      "/v1/users/me/contact-emails/preferred",
      { body: { email: "ana@example.com" } },
    );
    await waitFor(() =>
      expect(shown(result.current.saved.rows)).toEqual([
        SIGN_IN,
        "ana@example.com *",
      ]),
    );

    api.GET.mockResolvedValue({ data: me() });
    api.POST.mockResolvedValue({ data: me() });
    await act(async () => result.current.remove.mutateAsync("ana@example.com"));
    expect(api.POST).toHaveBeenCalledWith(
      "/v1/users/me/contact-emails/remove",
      { body: { email: "ana@example.com" } },
    );
    await waitFor(() =>
      expect(shown(result.current.saved.rows)).toEqual([`${SIGN_IN} *`]),
    );
    expect(capture.mock.calls).toEqual([
      ["contact-email", { action: "prefer", ok: true }],
      ["contact-email", { action: "remove", ok: true }],
    ]);
  });

  it("says when there is no room for another", async () => {
    const { result, rerender } = draw();
    await waitFor(() => expect(result.current.saved.status).toBe("ready"));
    expect(result.current.saved.full).toBeNull();
    api.GET.mockResolvedValue({
      data: me(["1", "2", "3", "4", "5"].map((n) => `${n}@example.com`)),
    });
    act(() => result.current.saved.retry());
    rerender();
    await waitFor(() =>
      expect(result.current.saved.full).toBe("5 emails added"),
    );
  });
});

describe("contactEmailRows", () => {
  it("shows a sign-in email Apple hides as hidden, and an added one stands in for it", () => {
    const rows = contactEmailRows({
      email: "k7q2@privaterelay.appleid.com",
      contact_emails: ["ana@example.com"],
    });
    expect(shown(rows)).toEqual(["Hidden by Apple", "ana@example.com *"]);
    expect(rows[0]).toMatchObject({ canPrefer: false, canRemove: false });
  });

  it("shows an added email that is now the sign-in one once, to stay", () => {
    const rows = contactEmailRows({
      email: SIGN_IN,
      contact_emails: ["ana@example.com", SIGN_IN],
      contact_email: SIGN_IN,
    });
    expect(shown(rows)).toEqual([`${SIGN_IN} *`, "ana@example.com"]);
    expect(rows[0]).toMatchObject({ canRemove: false });
  });

  it("leaves out the stand-in of an account with no address", () => {
    expect(contactEmailRows({ email: "abc@users.invalid" })).toEqual([]);
  });
});
