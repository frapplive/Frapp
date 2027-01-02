/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOM_FIELD_AUDIENCE_LINE,
  NICKNAME_COPY,
  OWN_CUSTOM_FIELDS_COPY as COPY,
} from "@repo/validation";

/** Your chapter's fields and nickname on your Profile, for web and the phone. */
const state = vi.hoisted(() => ({
  permissions: ["members:view"],
  fields: undefined as unknown[] | undefined,
  save: vi.fn(),
  nickname: { shown: true, value: "Mayk" as string | null },
  saveNickname: vi.fn(),
}));
vi.mock("./use-user", () => ({ usePermissionList: () => state.permissions }));
vi.mock("./use-nickname", () => ({
  useOwnNicknameRow: () => ({
    ...state.nickname,
    coming: false,
    label: "Nickname",
    save: state.saveNickname,
  }),
}));
vi.mock("./own-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnCustomFields: () => ({ data: state.fields }),
  useUpdateOwnCustomFields: () => ({
    mutateAsync: state.save,
    isPending: false,
  }),
}));

import type { OwnCustomField } from "./own-custom-fields";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  useNicknameForm,
  useOwnDetailForm,
  useOwnDetails,
} from "./use-own-details";

const field = (over: Partial<OwnCustomField> = {}) =>
  ({
    field_id: "f1",
    key: "size",
    label: "T-shirt size",
    type: "select",
    visibility: "chapter",
    required: false,
    choices: ["S", "M", "L"],
    max_length: null,
    value: "M",
    ...over,
  }) as OwnCustomField;

const toasts = {
  toast: vi.fn(),
  errorToast: vi.fn(),
  clearFailure: vi.fn(),
};
const NO_CONNECTION = new TypeError("Failed to fetch");
/** A write that answers when the test says so. */
const held = () => {
  let answer!: (value?: unknown) => void;
  let refuse!: (error: unknown) => void;
  const write = new Promise((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { write, answer, refuse };
};

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = ["members:view"];
  state.fields = [field()];
  state.nickname = { shown: true, value: "Mayk" };
  state.save.mockReset().mockResolvedValue([]);
  state.saveNickname.mockReset();
});

describe("useOwnDetails", () => {
  const rows = () => renderHook(() => useOwnDetails(toasts)).result;

  it("marks every field fewer than the chapter sees, whatever its type", () => {
    state.fields = [
      field(),
      field({ field_id: "f2", type: "boolean", visibility: "exec" }),
      field({ field_id: "f3", type: "text", visibility: "exec" }),
    ];
    expect(rows().current.fields.map(({ mark }) => mark?.word)).toEqual([
      undefined,
      CUSTOM_FIELD_AUDIENCE_LINE.exec,
      CUSTOM_FIELD_AUDIENCE_LINE.exec,
    ]);
  });

  it("has no fields for someone who can't read the directory", () => {
    state.permissions = [];
    expect(rows().current.fields).toEqual([]);
  });

  it("has no nickname while the chapter shows none", () => {
    state.nickname = { shown: false, value: "Mayk" };
    expect(rows().current.nickname).toBeNull();
  });

  it("saves a pick, says so, and takes the last failure down first", async () => {
    const result = rows();
    await act(async () => result.current.saveNow(field(), "L"));
    expect(state.save).toHaveBeenCalledWith([{ field_id: "f1", value: "L" }]);
    expect(toasts.clearFailure).toHaveBeenCalledOnce();
    expect(toasts.toast).toHaveBeenCalledWith({ line: COPY.saved });
  });

  it("clears a value, and sends nothing for the one it has", async () => {
    const result = rows();
    await act(async () => result.current.saveNow(field(), "M"));
    await act(async () => result.current.saveNow(field({ value: null }), ""));
    expect(state.save).not.toHaveBeenCalled();
    await act(async () => result.current.saveNow(field(), ""));
    expect(state.save).toHaveBeenCalledWith([{ field_id: "f1", value: null }]);
  });

  it("says why a required field can't be cleared, and sends nothing", async () => {
    const result = rows();
    await act(async () =>
      result.current.saveNow(field({ required: true }), ""),
    );
    expect(state.save).not.toHaveBeenCalled();
    expect(toasts.errorToast.mock.lastCall![0].line).toMatch(
      new RegExp(`^${COPY.saveFailed}\\. .+`),
    );
  });

  it("offers Try again only for what trying again can fix", async () => {
    const result = rows();
    state.save.mockRejectedValueOnce(NO_CONNECTION);
    await act(async () => result.current.saveNow(field(), "L"));
    const { retry } = toasts.errorToast.mock.lastCall![0];
    await act(async () => retry());
    expect(state.save).toHaveBeenCalledTimes(2);
    expect(state.save.mock.lastCall).toEqual(state.save.mock.calls[0]);

    state.save.mockRejectedValueOnce({
      statusCode: 400,
      message: "Pick one of the choices",
    });
    await act(async () => result.current.saveNow(field(), "S"));
    expect(toasts.errorToast.mock.lastCall![0]).toMatchObject({
      line: `${COPY.saveFailed}. Pick one of the choices.`,
      retry: undefined,
    });
  });

  it("edits a field as it was last read", () => {
    const { result, rerender } = renderHook(() => useOwnDetails(toasts));
    act(() => result.current.edit(field()));
    expect(result.current.editing?.value).toBe("M");
    state.fields = [field({ value: "S" })];
    rerender();
    expect(result.current.editing?.value).toBe("S");
    act(() => result.current.stopEditing());
    expect(result.current.editing).toBeNull();
  });
});

describe("useOwnDetailForm", () => {
  const typed = field({ label: "Allergies", type: "text", value: "Nuts" });
  const open = (of = typed) => {
    const onClose = vi.fn();
    const form = renderHook(() =>
      useOwnDetailForm({ field: of, onClose, ...toasts }),
    );
    return { ...form, onClose };
  };

  it("saves what was typed once, however fast Save is pressed", async () => {
    const { write, answer } = held();
    state.save.mockReturnValue(write);
    const { result, onClose } = open();
    act(() => result.current.setValue("Peanuts"));
    act(() => {
      result.current.save();
      result.current.save();
    });
    expect(state.save.mock.calls).toEqual([
      [[{ field_id: "f1", value: "Peanuts" }]],
    ]);
    expect(result.current.pending).toBe(true);
    await act(async () => answer([]));
    expect(result.current.pending).toBe(false);
    expect(toasts.toast).toHaveBeenCalledWith({ line: COPY.saved });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("just closes when nothing changed", () => {
    const { result, onClose } = open();
    act(() => result.current.save());
    expect(state.save).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows a phone as every screen does, and tidies one as it is left", () => {
    const { result } = open(field({ type: "phone", value: "+15185550142" }));
    expect(result.current.value).toBe("(518) 555-0142");
    act(() => result.current.setValue("5185550117"));
    act(() => result.current.tidy());
    expect(result.current.value).toBe("(518) 555-0117");
  });

  it("says under the field what the check refuses, until it is changed", () => {
    const { result, onClose } = open(field({ type: "number", value: "4" }));
    act(() => result.current.setValue("four"));
    act(() => result.current.save());
    expect(result.current.error).toBeTruthy();
    expect(state.save).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    act(() => result.current.setValue("4"));
    expect(result.current.error).toBeNull();
  });

  it("says under the field why the API refused it", async () => {
    state.save.mockRejectedValue({
      statusCode: 400,
      message: "Keep it under 20 characters",
    });
    const { result, onClose } = open();
    act(() => result.current.setValue("Peanuts"));
    await act(async () => result.current.save());
    expect(result.current.error).toBe("Keep it under 20 characters");
    expect(result.current.failure).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves what trying again can fix to the toast, and can be sent again", async () => {
    state.save.mockRejectedValueOnce(NO_CONNECTION);
    const { result, onClose } = open();
    act(() => result.current.setValue("Peanuts"));
    await act(async () => result.current.save());
    expect(result.current.error).toBeNull();
    expect(result.current.failure).toMatchObject({ retry: true });
    await act(async () => result.current.save());
    expect(result.current.failure).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("cancelled while it saves, it closes nothing and still says how it went", async () => {
    const first = held();
    state.save.mockReturnValueOnce(first.write);
    const went = open();
    act(() => went.result.current.setValue("Peanuts"));
    act(() => went.result.current.save());
    went.unmount();
    await act(async () => first.answer([]));
    expect(went.onClose).not.toHaveBeenCalled();
    expect(toasts.toast).toHaveBeenCalledWith({ line: COPY.saved });

    const second = held();
    state.save.mockReturnValueOnce(second.write);
    const lost = open();
    act(() => lost.result.current.setValue("Peanuts"));
    act(() => lost.result.current.save());
    lost.unmount();
    await act(async () => second.refuse(NO_CONNECTION));
    expect(toasts.errorToast.mock.lastCall![0].line).toContain(COPY.saveFailed);
  });
});

describe("a form of a page's own, which is left without asking", () => {
  const typed = field({ label: "Allergies", type: "text", value: "Nuts" });
  const open = () =>
    renderHook(() =>
      useOwnDetailForm({
        field: typed,
        onClose: vi.fn(),
        ...toasts,
        keeps: true,
      }),
    );
  beforeEach(() => dropAllKeptDrafts());

  it("keeps what was typed for when it is opened again", () => {
    const first = open();
    expect(first.result.current.restored).toBe(false);
    act(() => first.result.current.setValue("Peanuts"));
    first.unmount();
    const { result } = open();
    expect(result.current.value).toBe("Peanuts");
    expect(result.current.restored).toBe(true);
    act(() => result.current.startOver());
    expect(result.current.value).toBe("Nuts");
    expect(result.current.restored).toBe(false);
  });

  it("keeps nothing once it is saved, and everything when that failed", async () => {
    const saved = open();
    state.save.mockResolvedValueOnce([]);
    act(() => saved.result.current.setValue("Peanuts"));
    await act(async () => saved.result.current.save());
    saved.unmount();
    expect(open().result.current.restored).toBe(false);

    const failed = open();
    const { write, refuse } = held();
    state.save.mockReturnValueOnce(write);
    act(() => failed.result.current.setValue("Shellfish"));
    act(() => failed.result.current.save());
    failed.unmount();
    // Not offered a second time while it may still land.
    expect(open().result.current.restored).toBe(false);
    await act(async () => refuse(NO_CONNECTION));
    expect(open().result.current.value).toBe("Shellfish");
  });

  it("is no business of a dialog's, which asks before it closes", () => {
    const dialog = () =>
      renderHook(() =>
        useOwnDetailForm({ field: typed, onClose: vi.fn(), ...toasts }),
      );
    const first = dialog();
    act(() => first.result.current.setValue("Peanuts"));
    first.unmount();
    expect(dialog().result.current.value).toBe("Nuts");
  });
});

describe("useNicknameForm", () => {
  const open = () => {
    const onClose = vi.fn();
    const form = renderHook(() =>
      useNicknameForm({
        row: { value: "Mayk", save: state.saveNickname },
        onClose,
        ...toasts,
      }),
    );
    return { ...form, onClose };
  };

  it("saves once, says so and closes", async () => {
    const { write, answer } = held();
    state.saveNickname.mockReturnValue(write);
    const { result, onClose } = open();
    expect(result.current.value).toBe("Mayk");
    act(() => result.current.setValue("May"));
    act(() => {
      result.current.save();
      result.current.save();
    });
    expect(state.saveNickname.mock.calls).toEqual([["May"]]);
    await act(async () => answer({ problem: null, saved: true }));
    expect(toasts.toast).toHaveBeenCalledWith({ line: NICKNAME_COPY.saved });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes in silence when nothing changed", async () => {
    state.saveNickname.mockResolvedValue({ problem: null, saved: false });
    const { result, onClose } = open();
    await act(async () => result.current.save());
    expect(toasts.toast).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps a refused one with why under it, until it is changed", async () => {
    state.saveNickname.mockResolvedValue({ problem: "No links", saved: false });
    const { result, onClose } = open();
    await act(async () => result.current.save());
    expect(result.current.error).toBe("No links");
    expect(onClose).not.toHaveBeenCalled();
    act(() => result.current.setValue("May"));
    expect(result.current.error).toBeNull();
  });

  it.each([
    [400, NICKNAME_COPY.taken],
    [403, NICKNAME_COPY.off],
  ])(
    "says why the API refused one, under it (%s)",
    async (statusCode, message) => {
      state.saveNickname.mockRejectedValue({ statusCode, message });
      const { result, onClose } = open();
      await act(async () => result.current.save());
      expect(result.current.error).toBe(message);
      expect(result.current.failure).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it("offers to try again when it only didn't get through", async () => {
    state.saveNickname.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = open();
    await act(async () => result.current.save());
    expect(result.current.error).toBeNull();
    expect(result.current.failure).toMatchObject({ retry: true });
    expect(result.current.failure!.line).toContain(NICKNAME_COPY.saveFailed);
  });

  it("says one that failed after its page was left in a toast", async () => {
    const { write, refuse } = held();
    state.saveNickname.mockReturnValue(write);
    const { result, unmount, onClose } = open();
    act(() => result.current.save());
    unmount();
    await act(async () =>
      refuse({ statusCode: 400, message: NICKNAME_COPY.taken }),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(toasts.errorToast.mock.lastCall![0].line).toBe(
      `${NICKNAME_COPY.saveFailed}. ${NICKNAME_COPY.taken}`,
    );
  });
});
