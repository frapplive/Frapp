import { act, renderHook } from "@testing-library/react";
import { SERVICE_RECEIPT_REQUIRED_CODE } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLogDraft, PROFILE_RECORDS_WORDS } from "./profile-records";
import { useLogHoursForm } from "./use-log-hours";

/**
 * Log hours, as both apps hold it: a close keeps the draft, the proof goes up
 * on Send and only once, and a refusal over proof asks for it. What each app
 * draws is its own `profile-records.spec.tsx`.
 */
const api = vi.hoisted(() => ({
  permissions: [] as string[],
  workflows: undefined as { key: string; enabled: boolean }[] | undefined,
  configAsked: [] as boolean[],
  create: vi.fn(),
  request: vi.fn(),
}));
vi.mock("./use-user", () => ({ usePermissionList: () => api.permissions }));
vi.mock("./use-org-config", () => ({
  useOrgConfig: ({ enabled }: { enabled: boolean }) => {
    api.configAsked.push(enabled);
    return {
      data: enabled && api.workflows ? { workflows: api.workflows } : undefined,
    };
  },
}));
vi.mock("./use-service-entries", () => ({
  useCreateServiceEntry: () => ({ mutateAsync: api.create }),
  useRequestServiceProofUploadUrl: () => ({ mutateAsync: api.request }),
}));

const upload = vi.fn();
const toast = vi.fn();
const form = () =>
  renderHook(() => useLogHoursForm<string>({ upload, toast })).result;
type Form = ReturnType<typeof form>;

/** Opens it with everything but proof filled in. */
function fill(log: Form) {
  act(() => log.current.show());
  act(() => log.current.edit({ description: "Food bank" }));
}
const press = (log: Form) =>
  act(async () => {
    log.current.send();
  });
const refusal = (code?: string) => ({ statusCode: 400, code, message: "No" });

beforeEach(() => {
  api.permissions = [];
  api.workflows = undefined;
  api.configAsked = [];
  api.create.mockReset().mockResolvedValue({});
  upload.mockReset().mockResolvedValue({ path: "proof/1" });
  toast.mockReset();
});

describe("useLogHoursForm's draft", () => {
  it("is kept by a close, and the next open says so", () => {
    const log = form();
    fill(log);
    expect(log.current.restored).toBe(false);
    act(() => log.current.close());
    expect(log.current.open).toBe(false);
    act(() => log.current.show());
    expect(log.current.open).toBe(true);
    expect(log.current.draft.description).toBe("Food bank");
    expect(log.current.restored).toBe(true);
  });

  it("says nothing was restored when only spaces were typed", () => {
    const log = form();
    act(() => log.current.show());
    act(() => log.current.edit({ description: "  " }));
    expect(log.current.changed).toBe(false);
    act(() => log.current.close());
    act(() => log.current.show());
    expect(log.current.restored).toBe(false);
  });

  it("counts a proof alone as something to lose", () => {
    const log = form();
    act(() => log.current.show());
    act(() => log.current.addProof("photo"));
    expect(log.current.changed).toBe(true);
    act(() => log.current.close());
    act(() => log.current.show());
    expect(log.current.restored).toBe(true);
    expect(log.current.proof).toBe("photo");
    act(() => log.current.removeProof());
    expect(log.current.proof).toBeNull();
  });

  it("is let go by Discard, which closes, and by emptying it, which doesn't", () => {
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    act(() => log.current.refuseProof("Too large"));
    act(() => log.current.discard());
    expect(log.current.open).toBe(false);
    expect(log.current.failure).toBeNull();
    expect(log.current.draft).toEqual(emptyLogDraft());
    expect(log.current.proof).toBeNull();

    fill(log);
    act(() => log.current.addProof("photo"));
    act(() => log.current.close());
    act(() => log.current.show());
    act(() => log.current.empty());
    expect(log.current.open).toBe(true);
    expect(log.current.restored).toBe(false);
    expect(log.current.changed).toBe(false);
  });

  it("is replaced by the entry Log it again starts from", () => {
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    act(() => log.current.close());
    act(() => log.current.show());
    const again = { ...emptyLogDraft(), description: "Tabling" };
    act(() => log.current.show(again));
    expect(log.current.draft).toEqual(again);
    expect(log.current.proof).toBeNull();
    expect(log.current.restored).toBe(false);
  });
});

describe("useLogHoursForm's proof", () => {
  it("is asked for up front where an officer's config says so", () => {
    api.permissions = ["chapter-config:view"];
    api.workflows = [{ key: "wf_hours_receipt", enabled: true }];
    const log = form();
    expect(api.configAsked).not.toContain(true);
    fill(log);
    expect(log.current.required).toBe(true);
    expect(log.current.unmet).toBe(PROFILE_RECORDS_WORDS.unmetProof);
    act(() => log.current.addProof("photo"));
    expect(log.current.unmet).toBeNull();
  });

  it("never reads the config for a member who can't", () => {
    api.workflows = [{ key: "wf_hours_receipt", enabled: true }];
    const log = form();
    fill(log);
    expect(api.configAsked).not.toContain(true);
    expect(log.current.required).toBe(false);
  });

  it("is asked for once the API says the chapter wants it", async () => {
    api.create.mockRejectedValueOnce(refusal(SERVICE_RECEIPT_REQUIRED_CODE));
    const log = form();
    fill(log);
    await press(log);
    expect(log.current.open).toBe(true);
    expect(log.current.required).toBe(true);
    expect(log.current.failure).toBe(
      `${PROFILE_RECORDS_WORDS.sendFailed}. ${PROFILE_RECORDS_WORDS.unmetProof}.`,
    );
    await press(log);
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it("goes up once, and is kept for a retry of the entry", async () => {
    api.create.mockRejectedValueOnce({ statusCode: 500, message: "No" });
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    await press(log);
    expect(log.current.failure).not.toBeNull();
    await press(log);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith("photo", api.request);
    expect(api.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ proof_path: "proof/1" }),
    );
  });

  it("goes up afresh once the API turned its path down", async () => {
    api.create.mockRejectedValueOnce(refusal());
    upload.mockResolvedValueOnce({ path: "proof/1" });
    upload.mockResolvedValueOnce({ path: "proof/2" });
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    await press(log);
    expect(log.current.proof).toBe("photo");
    await press(log);
    expect(api.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ proof_path: "proof/2" }),
    );
  });

  it("that can't go up says why, and logs nothing", async () => {
    upload.mockResolvedValueOnce({ line: "No signal", retry: true });
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    await press(log);
    expect(log.current.failure).toEqual({ line: "No signal", retry: true });
    expect(log.current.sending).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
    act(() => log.current.addProof("another"));
    expect(log.current.failure).toBeNull();
  });

  it("that can't be used says why, and keeps the one there was", () => {
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    act(() => log.current.refuseProof("Too large"));
    expect(log.current.failure).toBe("Too large");
    expect(log.current.proof).toBe("photo");
  });
});

describe("useLogHoursForm's Send", () => {
  it("does nothing until the form is filled in", async () => {
    const log = form();
    act(() => log.current.show());
    await press(log);
    expect(log.current.unmet).not.toBeNull();
    expect(api.create).not.toHaveBeenCalled();
  });

  it("logs it, says so, closes and starts empty", async () => {
    const log = form();
    fill(log);
    await press(log);
    expect(toast).toHaveBeenCalledWith({ line: PROFILE_RECORDS_WORDS.sent });
    expect(log.current.open).toBe(false);
    expect(log.current.draft).toEqual(emptyLogDraft());
    act(() => log.current.show());
    expect(log.current.restored).toBe(false);
  });

  it("can't be closed or pressed again while it sends", async () => {
    let land = () => {};
    api.create.mockReturnValueOnce(
      new Promise<void>((resolve) => (land = resolve)),
    );
    const log = form();
    fill(log);
    await press(log);
    expect(log.current.sending).toBe(true);
    act(() => log.current.close());
    expect(log.current.open).toBe(true);
    await press(log);
    expect(api.create).toHaveBeenCalledTimes(1);
    await act(async () => land());
    expect(log.current.sending).toBe(false);
    expect(log.current.open).toBe(false);
  });

  it("logs the hours once for two presses in the same moment", async () => {
    const log = form();
    fill(log);
    await act(async () => {
      log.current.send();
      log.current.send();
    });
    expect(api.create).toHaveBeenCalledTimes(1);
    // The next hours can still be sent.
    fill(log);
    await press(log);
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("changes nothing while it sends, and gives the form back when that fails (#8900)", async () => {
    let refuse: (error: unknown) => void = () => {};
    api.create.mockReturnValueOnce(
      new Promise((_, reject) => (refuse = reject)),
    );
    const log = form();
    fill(log);
    act(() => log.current.addProof("photo"));
    await press(log);
    const { edit, addProof, removeProof, empty, discard } = log.current;
    act(() => edit({ description: "Something else" }));
    act(() => addProof("another"));
    act(() => removeProof());
    act(() => empty());
    act(() => discard());
    await act(async () => refuse(refusal()));
    expect(log.current).toMatchObject({
      open: true,
      sending: false,
      proof: "photo",
      draft: { description: "Food bank" },
    });
    act(() => log.current.edit({ description: "Food bank shift" }));
    expect(log.current.draft.description).toBe("Food bank shift");
  });

  it("says why it failed, afresh each time", async () => {
    api.create.mockRejectedValueOnce({ statusCode: 500, message: "No" });
    const log = form();
    fill(log);
    await press(log);
    expect(log.current.failure).toMatchObject({
      line: expect.stringContaining(PROFILE_RECORDS_WORDS.sendFailed),
    });
    let refuse: (error: unknown) => void = () => {};
    api.create.mockReturnValueOnce(
      new Promise((_, reject) => (refuse = reject)),
    );
    await press(log);
    expect(log.current.failure).toBeNull();
    await act(async () => refuse({ statusCode: 500, message: "No" }));
    expect(log.current.failure).not.toBeNull();
  });

  it("drops an old failure when something is typed or the form closes", async () => {
    api.create.mockRejectedValue({ statusCode: 500, message: "No" });
    const log = form();
    fill(log);
    await press(log);
    act(() => log.current.edit({ description: "Food bank shift" }));
    expect(log.current.failure).toBeNull();
    await press(log);
    expect(log.current.failure).not.toBeNull();
    act(() => log.current.close());
    expect(log.current.failure).toBeNull();
  });
});
