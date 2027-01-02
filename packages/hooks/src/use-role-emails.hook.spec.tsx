import { EVERYONE_ROLE_SYSTEM_KEY } from "@repo/validation";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const record = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({ record }));

import {
  useRemoveRoleEmail,
  useRoleEmail,
  useRoleEmailForm,
} from "./use-role-emails";

const api = { GET: vi.fn(), POST: vi.fn(), DELETE: vi.fn() };
const onSaved = vi.fn();
const sayFailed = vi.fn();

const TREASURER = { id: "r-treasurer" };
const ADDRESS = "treasurer@example.com";
const kept = (role_id: string, email: string, refused = false) => ({
  role_id,
  email,
  refused,
});
const emails = (...list: ReturnType<typeof kept>[]) => ({
  data: { offered: true, emails: list },
});
const refusal = (code: string, message: string) => ({
  error: { statusCode: 400, code, message },
});
const sent = {
  data: {
    email: ADDRESS,
    expires_at: "2027-01-02T12:00:00Z",
    resend_after_seconds: 60,
  },
};

function draw({
  role = TREASURER,
  canManage = true,
}: {
  role?: NonNullable<Parameters<typeof useRoleEmail>[0]>;
  canManage?: boolean;
} = {}) {
  const queryClient = createTestQueryClient();
  return renderHook(
    () => ({
      row: useRoleEmail(role, canManage),
      other: useRoleEmail({ id: "r-rush" }, canManage),
      form: useRoleEmailForm({ roleId: role.id, onSaved, sayFailed }),
      remove: useRemoveRoleEmail(role.id),
    }),
    {
      wrapper: createHookWrapper({ client: api, queryClient, chapterId: "c1" }),
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  api.GET.mockResolvedValue(emails());
});

describe("a role's email on its page (#6598)", () => {
  it("is offered once the chapter has a Drive folder", async () => {
    api.GET.mockResolvedValue({ data: { offered: false, emails: [] } });
    const before = draw();
    await waitFor(() => expect(api.GET).toHaveBeenCalledOnce());
    await act(async () => {});
    expect(before.result.current.row.offered).toBe(false);
    before.unmount();

    api.GET.mockResolvedValue(emails(kept(TREASURER.id, ADDRESS, true)));
    const { result } = draw();
    expect(result.current.row).toMatchObject({ coming: true, offered: false });
    await waitFor(() => expect(result.current.row.offered).toBe(true));
    expect(result.current.row).toMatchObject({
      coming: false,
      failed: null,
      offered: true,
      email: ADDRESS,
      refused: true,
    });
    expect(result.current.other).toMatchObject({
      offered: true,
      email: null,
      refused: false,
    });
  });

  it("is still there once the chapter has no folder, for whoever takes it off", async () => {
    const left = emails(kept(TREASURER.id, ADDRESS));
    api.GET.mockResolvedValue({ data: { ...left.data, offered: false } });
    const { result } = draw();
    await waitFor(() => expect(result.current.row.email).toBe(ADDRESS));
    expect(result.current.row.offered).toBe(false);
  });

  it("says it couldn't be read, and reads it again", async () => {
    api.GET.mockResolvedValue({ error: { statusCode: 500 } });
    const { result } = draw();
    await waitFor(() => expect(result.current.row.failed).not.toBeNull());
    expect(result.current.row.coming).toBe(false);
    api.GET.mockResolvedValue(emails(kept(TREASURER.id, ADDRESS)));
    act(() => result.current.row.failed!.retry());
    await waitFor(() => expect(result.current.row.email).toBe(ADDRESS));
    expect(result.current.row.failed).toBeNull();
  });

  it("isn't for Everyone", async () => {
    const { result } = draw({
      role: { id: "r-all", system_key: EVERYONE_ROLE_SYSTEM_KEY },
    });
    await waitFor(() => expect(result.current.other.offered).toBe(true));
    expect(result.current.row.offered).toBe(false);
  });

  it("isn't read by someone who can't manage roles", async () => {
    const { result } = draw({ canManage: false });
    await act(async () => {});
    expect(api.GET).not.toHaveBeenCalled();
    expect(result.current.row.offered).toBe(false);
  });
});

describe("changing a role's email", () => {
  async function toCode() {
    const view = draw();
    await waitFor(() => expect(view.result.current.row.offered).toBe(true));
    api.POST.mockResolvedValueOnce(sent);
    act(() => view.result.current.form.setEmail(` ${ADDRESS} `));
    await act(async () => view.result.current.form.main.press());
    expect(view.result.current.form.sentTo).toBe(ADDRESS);
    return view;
  }

  it("sends a code, checks it, and shows the address at once", async () => {
    api.GET.mockResolvedValue(emails(kept("r-rush", "rush@example.com")));
    const { result } = await toCode();
    expect(api.POST).toHaveBeenLastCalledWith("/v1/roles/{id}/email", {
      params: { path: { id: TREASURER.id } },
      body: { email: ADDRESS },
    });
    // It is the role's only once the code is right.
    expect(result.current.row.email).toBeNull();

    api.POST.mockResolvedValueOnce({ data: kept(TREASURER.id, ADDRESS) });
    act(() => result.current.form.setCode("123456"));
    await act(async () => result.current.form.main.press());
    expect(api.POST).toHaveBeenLastCalledWith("/v1/roles/{id}/email/confirm", {
      params: { path: { id: TREASURER.id } },
      body: { code: "123456" },
    });
    expect(onSaved).toHaveBeenCalledOnce();
    await waitFor(() => expect(result.current.row.email).toBe(ADDRESS));
    expect(result.current.other.email).toBe("rush@example.com");
    // The list is kept, not read again.
    expect(api.GET).toHaveBeenCalledOnce();
    // What happened is recorded, never the address or the role.
    expect(record.mock.calls).toEqual([
      ["role-email", { action: "send", ok: true }],
      ["role-email", { action: "confirm", ok: true }],
    ]);
  });

  it("puts a new address in the old one's place", async () => {
    api.GET.mockResolvedValue(
      emails(kept(TREASURER.id, "old@example.com", false)),
    );
    const { result } = await toCode();
    expect(result.current.row.email).toBe("old@example.com");
    api.POST.mockResolvedValueOnce({ data: kept(TREASURER.id, ADDRESS) });
    await act(async () => result.current.form.check("123456"));
    await waitFor(() =>
      expect(result.current.row).toMatchObject({
        offered: true,
        email: ADDRESS,
        refused: false,
      }),
    );
  });

  it("says a refused address and a wrong code on their fields", async () => {
    const { result } = draw();
    act(() => result.current.form.setEmail("treasurer"));
    await act(async () => result.current.form.main.press());
    expect(result.current.form.error).toBe(
      "Enter an email address you can open.",
    );
    expect(api.POST).not.toHaveBeenCalled();

    api.POST.mockResolvedValueOnce(
      refusal("contact_email.code.rate_limited", "Try again in an hour."),
    );
    act(() => result.current.form.setEmail(ADDRESS));
    await act(async () => result.current.form.main.press());
    expect(result.current.form.error).toBe("Try again in an hour.");
    expect(result.current.form.sentTo).toBeNull();

    api.POST.mockResolvedValueOnce(sent);
    await act(async () => result.current.form.main.press());
    api.POST.mockResolvedValueOnce(
      refusal("contact_email.code.wrong", "That code isn't right."),
    );
    act(() => result.current.form.setCode("000000"));
    await act(async () => result.current.form.check("000000"));
    expect(result.current.form.error).toBe("That code isn't right.");
    expect(result.current.form.code).toBe("");
    expect(onSaved).not.toHaveBeenCalled();
    expect(sayFailed).not.toHaveBeenCalled();
    expect(record.mock.calls).toEqual([
      ["role-email", { action: "send", ok: false }],
      ["role-email", { action: "send", ok: true }],
      ["role-email", { action: "confirm", ok: false }],
    ]);
  });

  it("takes it off the role at once, and only off that one", async () => {
    api.GET.mockResolvedValue(
      emails(
        kept(TREASURER.id, ADDRESS, false),
        kept("r-rush", "rush@example.com"),
      ),
    );
    const { result } = draw();
    await waitFor(() => expect(result.current.row.email).toBe(ADDRESS));
    api.DELETE.mockResolvedValue({});
    await act(async () => result.current.remove.mutateAsync());
    expect(api.DELETE).toHaveBeenCalledWith("/v1/roles/{id}/email", {
      params: { path: { id: TREASURER.id } },
    });
    await waitFor(() =>
      expect(result.current.row).toMatchObject({
        offered: true,
        email: null,
        refused: false,
      }),
    );
    expect(result.current.other.email).toBe("rush@example.com");
    expect(record.mock.calls).toEqual([
      ["role-email", { action: "remove", ok: true }],
    ]);
  });

  it("keeps the address when taking it off was refused", async () => {
    api.GET.mockResolvedValue(emails(kept(TREASURER.id, ADDRESS)));
    const { result } = draw();
    await waitFor(() => expect(result.current.row.email).toBe(ADDRESS));
    api.DELETE.mockResolvedValue(refusal("role.rank", "Not yours to change."));
    await act(async () => {
      await expect(result.current.remove.mutateAsync()).rejects.toMatchObject({
        code: "role.rank",
      });
    });
    expect(result.current.row.email).toBe(ADDRESS);
    expect(record.mock.calls).toEqual([
      ["role-email", { action: "remove", ok: false }],
    ]);
  });
});
