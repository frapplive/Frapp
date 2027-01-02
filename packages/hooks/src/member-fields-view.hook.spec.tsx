import { act, renderHook } from "@testing-library/react";
import {
  MEMBER_FIELD_TYPES,
  MEMBER_FIELD_VISIBILITIES,
  type ChapterCustomField,
} from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";

const { state } = vi.hoisted(() => ({
  state: {
    update: vi.fn(),
    create: vi.fn(),
    remove: vi.fn(),
    creating: false,
    orderFailed: undefined as ((error: unknown) => void) | undefined,
  },
}));
vi.mock("./use-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUpdateCustomField: () => ({ mutateAsync: state.update }),
  useCreateCustomField: () => ({
    mutateAsync: state.create,
    isPending: state.creating,
  }),
  useDeleteCustomField: () => ({ mutateAsync: state.remove }),
}));
vi.mock("./members-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberFieldOrder: (onFailed: (error: unknown) => void) => {
    state.orderFailed = onFailed;
    return { fields: [] };
  },
}));

import {
  MEMBER_FIELD_TYPE_OPTIONS,
  MEMBER_FIELD_VISIBILITY_OPTIONS,
  memberFieldChoices,
  memberFieldMeta,
  useDeleteMemberField,
  useMemberFieldEditor,
  useMemberFieldList,
  useNewMemberField,
} from "./member-fields-view";

const field = (extra: Partial<ChapterCustomField> = {}): ChapterCustomField =>
  ({
    id: "f1",
    key: "hometown",
    label: "Hometown",
    type: "text",
    required: false,
    sensitive: false,
    visibility: "chapter",
    sort: 0,
    options: null,
    ...extra,
  }) as ChapterCustomField;

const errorToast = vi.fn(() => 1);
const online = () => false;
const offline = () => true;
const nope = { statusCode: 403, message: "Forbidden" };
/** A failure's whole line: what failed, then why. */
const refused = (what: string) => `${what}. Your role can't do this.`;

/**
 * Member fields (#7508): the rules web's and the phone's pages both read.
 * Each app's own spec checks that its page draws them.
 */
describe("member fields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.creating = false;
    state.update.mockResolvedValue(undefined);
    state.create.mockResolvedValue({ id: "f9" });
    state.remove.mockResolvedValue(undefined);
  });

  it("names a row's type, flags and who sees it", () => {
    const visibility = MEMBER_FIELD_VISIBILITY_OPTIONS.find(
      (option) => option.value === "chapter",
    )!;
    const type = MEMBER_FIELD_TYPE_OPTIONS.find(
      (option) => option.value === "text",
    )!;
    const meta = memberFieldMeta(field({ required: true }));
    expect(meta.startsWith(type.label)).toBe(true);
    expect(meta).toContain("Required");
    expect(meta.endsWith(` · ${visibility.label}`)).toBe(true);
  });

  it("offers every type and everyone a field can be shown to", () => {
    expect(MEMBER_FIELD_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      ...MEMBER_FIELD_TYPES,
    ]);
    expect(
      MEMBER_FIELD_VISIBILITY_OPTIONS.map((option) => option.value),
    ).toEqual([...MEMBER_FIELD_VISIBILITIES]);
  });

  it("says a move that failed", () => {
    renderHook(() => useMemberFieldList({ errorToast }));
    state.orderFailed!(nope);
    expect(errorToast).toHaveBeenCalledWith({
      line: refused("Couldn't save the order"),
      track: "members-fields: order failed",
    });
  });

  describe("a field's saves", () => {
    const edit = (
      subject = field(),
      env: { refuseOffline?: () => boolean; isOffline?: boolean } = {},
    ) =>
      renderHook(() =>
        useMemberFieldEditor(subject, {
          errorToast,
          refuseOffline: online,
          isOffline: false,
          ...env,
        }),
      ).result.current;

    it("sends each control's change alone", () => {
      edit().setVisibility("exec");
      edit().setRequired(true);
      edit().setSensitive(true);
      expect(state.update.mock.calls.map(([sent]) => sent)).toEqual([
        { id: "f1", body: { visibility: "exec" } },
        { id: "f1", body: { required: true } },
        { id: "f1", body: { sensitive: true } },
      ]);
    });

    it("says a switch that failed in a toast", async () => {
      state.update.mockRejectedValue(nope);
      const switches = edit();
      await act(async () => switches.setRequired(true));
      expect(errorToast).toHaveBeenCalledTimes(1);
      expect(errorToast).toHaveBeenCalledWith({
        line: refused("Couldn't change Hometown"),
        track: "members-fields: failed",
      });
    });

    it("says a failed Permissions or Sensitive in the same words", async () => {
      state.update.mockRejectedValue(nope);
      const controls = edit();
      await act(async () => controls.setVisibility("exec"));
      await act(async () => controls.setSensitive(true));
      expect(errorToast.mock.calls).toEqual(
        Array(2).fill([
          {
            line: refused("Couldn't change Hometown"),
            track: "members-fields: failed",
          },
        ]),
      );
    });

    it("sends no switch while offline", () => {
      edit(field(), { refuseOffline: offline }).setRequired(true);
      expect(state.update).not.toHaveBeenCalled();
    });

    it("answers a rename with true, or why it failed, and no toast", async () => {
      await expect(edit().rename("Home city")).resolves.toBe(true);
      expect(state.update).toHaveBeenCalledWith({
        id: "f1",
        body: { label: "Home city" },
      });
      state.update.mockRejectedValue(nope);
      await expect(edit().rename("X")).resolves.toBe(
        refused("Couldn't rename Hometown"),
      );
      expect(errorToast).not.toHaveBeenCalled();
    });

    it("answers a rename offline without sending it", async () => {
      await expect(
        edit(field(), { isOffline: true }).rename("X"),
      ).resolves.toBe("You're offline. Reconnect to change this.");
      expect(state.update).not.toHaveBeenCalled();
    });

    it("shows, checks and saves the longest answer", async () => {
      expect(edit().maxLength).toBe("");
      const long = edit(field({ options: { max_length: 40 } }));
      expect(long.maxLength).toBe("40");
      expect(long.checkMaxLength("0")).toBe("Longest answer starts at 1");
      expect(long.checkMaxLength("12")).toBeNull();
      expect(long.checkMaxLength("")).toBeNull();
      await expect(long.saveMaxLength("12")).resolves.toBe(true);
      expect(state.update).toHaveBeenLastCalledWith({
        id: "f1",
        body: { options: { max_length: 12 } },
      });
      await long.saveMaxLength("");
      expect(state.update.mock.lastCall![0].body.options).toBeNull();
      state.update.mockRejectedValue(nope);
      await expect(long.saveMaxLength("13")).resolves.toBe(
        refused("Couldn't change Hometown"),
      );
    });

    it("saves a pick-one field's options whole, and says a failure", async () => {
      const pick = edit(field({ type: "select", options: { choices: ["S"] } }));
      expect(pick.choices).toEqual(["S"]);
      expect(edit().choices).toEqual([]);
      state.update.mockRejectedValue(nope);
      await act(async () => pick.setChoices(["S", "M"]));
      expect(state.update).toHaveBeenCalledWith({
        id: "f1",
        body: { options: { choices: ["S", "M"] } },
      });
      expect(errorToast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: refused("Couldn't change the options"),
        }),
      );
    });
  });

  describe("a pick-one field's options", () => {
    const onChange = vi.fn();
    const list = (
      choices: string[],
      { keepOne = true, disabled = false } = {},
    ) => memberFieldChoices({ choices, keepOne, disabled, onChange });

    it("keeps the last option of a made field, not of a new one", () => {
      expect(list(["S"]).removable).toBe(false);
      expect(list(["S", "M"]).removable).toBe(true);
      expect(list(["S"], { keepOne: false }).removable).toBe(true);
      expect(list(["S", "M"], { disabled: true }).removable).toBe(false);
    });

    it("moves only when there are two, and it can save", () => {
      expect(list(["S"]).movable).toBe(false);
      expect(list(["S", "M"]).movable).toBe(true);
      expect(list(["S", "M"], { disabled: true }).movable).toBe(false);
    });

    it("hands back the whole list after a move, a removal or an addition", () => {
      list(["S", "M", "L"]).move(0, 2);
      expect(onChange).toHaveBeenLastCalledWith(["M", "L", "S"]);
      list(["S", "M", "L"]).remove("M");
      expect(onChange).toHaveBeenLastCalledWith(["S", "L"]);
      expect(list(["S"]).add(" M ")).toBe(true);
      expect(onChange).toHaveBeenLastCalledWith(["S", "M"]);
    });

    it("sends nothing for a blank, a repeat, or a row that isn't there", () => {
      expect(list(["S"]).add("  ")).toBe(false);
      expect(list(["S"]).add("s")).toBe(false);
      list(["S"]).move(4, 0);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    const onDeleted = vi.fn();
    const draw = (refuseOffline = online) =>
      renderHook(() =>
        useDeleteMemberField({ errorToast, refuseOffline, onDeleted }),
      ).result;

    it("asks first, then deletes once and says it's gone", async () => {
      const result = draw();
      expect(result.current.open).toBe(false);
      act(() => result.current.ask(field()));
      expect(result.current.open).toBe(true);
      expect(result.current.words.title).toBe("Delete Hometown?");
      expect(state.remove).not.toHaveBeenCalled();
      await act(async () => result.current.confirm());
      expect(state.remove).toHaveBeenCalledWith("f1");
      expect(onDeleted).toHaveBeenCalledTimes(1);
      // The box keeps its words while it fades, and a late press does nothing.
      expect(result.current.open).toBe(false);
      expect(result.current.words.title).toBe("Delete Hometown?");
      await act(async () => result.current.confirm());
      expect(state.remove).toHaveBeenCalledTimes(1);
    });

    it("deletes nothing after Cancel, or offline", async () => {
      const result = draw();
      act(() => result.current.ask(field()));
      act(() => result.current.close());
      await act(async () => result.current.confirm());
      const away = draw(offline);
      act(() => away.current.ask(field()));
      await act(async () => away.current.confirm());
      expect(away.current.open).toBe(false);
      expect(state.remove).not.toHaveBeenCalled();
    });

    it("stays, and says so, when the delete fails", async () => {
      state.remove.mockRejectedValue(nope);
      const result = draw();
      act(() => result.current.ask(field()));
      await act(async () => result.current.confirm());
      expect(onDeleted).not.toHaveBeenCalled();
      expect(errorToast).toHaveBeenCalledWith({
        line: refused("Couldn't delete Hometown"),
        track: "members-fields: delete failed",
      });
    });
  });

  describe("a new field", () => {
    const onCreated = vi.fn();
    const onUnnamed = vi.fn();
    const open = (refuseOffline = online) =>
      renderHook(() =>
        useNewMemberField({
          existing: [{ key: "hometown" }],
          errorToast,
          refuseOffline,
          onCreated,
          onUnnamed,
        }),
      );
    const draw = (refuseOffline = online) => open(refuseOffline).result;
    beforeEach(dropAllKeptDrafts);

    it("keeps what was put in when it is left, until it is discarded", () => {
      const left = open();
      expect(left.result.current.restored).toBe(false);
      act(() => left.result.current.set({ label: "Shirt size" }));
      left.unmount();
      const again = open();
      expect(again.result.current).toMatchObject({
        draft: { label: "Shirt size" },
        restored: true,
      });
      act(() => again.result.current.discard());
      expect(again.result.current.draft.label).toBe("");
      again.unmount();
      expect(draw().current.restored).toBe(false);
    });

    it("leaves the next one alone when it is made after it was left", async () => {
      let land: (made: unknown) => void = () => {};
      state.create.mockReturnValue(
        new Promise((resolve) => {
          land = resolve;
        }),
      );
      const left = open();
      act(() => left.result.current.set({ label: "Shirt size" }));
      act(() => left.result.current.submit());
      left.unmount();
      const next = open();
      expect(next.result.current).toMatchObject({
        draft: { label: "" },
        restored: false,
      });
      act(() => next.result.current.set({ label: "Major" }));
      await act(async () => land({ id: "f9" }));
      expect(onCreated).not.toHaveBeenCalled();
      next.unmount();
      expect(draw().current.draft.label).toBe("Major");
    });

    it("keeps one that couldn't be made after it was left", async () => {
      let refuse: (why: unknown) => void = () => {};
      state.create.mockReturnValue(
        new Promise((_, reject) => {
          refuse = reject;
        }),
      );
      const left = open();
      act(() => left.result.current.set({ label: "Shirt size" }));
      act(() => left.result.current.submit());
      left.unmount();
      await act(async () => refuse(nope));
      expect(errorToast).toHaveBeenCalledTimes(1);
      expect(draw().current.draft.label).toBe("Shirt size");
    });

    it("sends nothing until it has a name", () => {
      const result = draw();
      expect(result.current.missing).toBeTruthy();
      expect(result.current.changed).toBe(false);
      act(() => result.current.submit());
      expect(state.create).not.toHaveBeenCalled();
      act(() => result.current.set({ label: "Shirt size" }));
      expect(result.current.missing).toBeNull();
      expect(result.current.changed).toBe(true);
    });

    it("makes it with a key nobody has yet, then opens it", async () => {
      const result = draw();
      act(() => result.current.set({ label: "Hometown" }));
      await act(async () => result.current.submit());
      const [body] = state.create.mock.calls[0]!;
      expect(body).toMatchObject({ label: "Hometown", type: "text" });
      expect(body.key).not.toBe("hometown");
      expect(onCreated).toHaveBeenCalledWith("f9");
      expect(onUnnamed).not.toHaveBeenCalled();
    });

    it("goes back when the answer doesn't say which field it is", async () => {
      state.create.mockResolvedValue(undefined);
      const result = draw();
      act(() => result.current.set({ label: "A" }));
      await act(async () => result.current.submit());
      expect(onUnnamed).toHaveBeenCalledTimes(1);
      expect(onCreated).not.toHaveBeenCalled();
    });

    it("drops what only the old type used", () => {
      const result = draw();
      act(() => result.current.set({ label: "A", maxLength: "9" }));
      act(() => result.current.setType("select"));
      expect(result.current.draft).toMatchObject({
        label: "A",
        type: "select",
        maxLength: "",
      });
      act(() => result.current.set({ choices: ["S"] }));
      act(() => result.current.setType("text"));
      expect(result.current.draft.choices).toEqual([]);
    });

    it("sends nothing offline, or while one is on its way", () => {
      const away = draw(offline);
      act(() => away.current.set({ label: "A" }));
      act(() => away.current.submit());
      state.creating = true;
      const busy = draw();
      act(() => busy.current.set({ label: "A" }));
      expect(busy.current.pending).toBe(true);
      act(() => busy.current.submit());
      expect(state.create).not.toHaveBeenCalled();
    });

    it("says why it wasn't made, and keeps what was typed", async () => {
      state.create.mockRejectedValue(nope);
      const result = draw();
      act(() => result.current.set({ label: "A" }));
      await act(async () => result.current.submit());
      expect(errorToast).toHaveBeenCalledWith({
        line: refused("Couldn't add the field"),
        track: "members-fields: add field failed",
      });
      expect(result.current.draft.label).toBe("A");
      expect(onCreated).not.toHaveBeenCalled();
    });
  });
});
