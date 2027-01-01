import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import { OWN_PROFILE_WORDS, ownProfileOf } from "./own-profile";
import {
  useHasOwnProfileDraft,
  useOwnProfileForm,
} from "./use-own-profile-form";

/**
 * Edit profile, as both apps hold it: what Save sends, when it may, and the
 * draft a close keeps. The field rules are `profile-draft.spec.ts`'s; when
 * the form leaves is each app's own spec.
 */
const update = vi.hoisted(() => vi.fn());
const write = vi.hoisted(() => ({ pending: false }));
vi.mock("./use-user", () => ({
  useUpdateUser: () => ({ mutateAsync: update, isPending: write.pending }),
}));

const MAYA = {
  id: "u-maya",
  display_name: "Maya Kim",
  first_name: "Maya",
  last_name: "Kim",
  major: "Computer Science",
  bio: "Sophomore from Rochester.",
  graduation_year: 2028,
  birthday_month: 3,
  birthday_day: 4,
  birthday_visibility: "nobody",
};
const profile = (over: Record<string, unknown> = {}) =>
  ownProfileOf({ ...MAYA, ...over } as never)!;
const toast = vi.fn();

const open = (first = profile()) =>
  renderHook(({ on }) => useOwnProfileForm(on, { toast }), {
    initialProps: { on: first },
  });
const waiting = () => renderHook(() => useHasOwnProfileDraft()).result.current;

beforeEach(() => {
  dropAllKeptDrafts();
  update.mockReset().mockResolvedValue({});
  toast.mockReset();
  write.pending = false;
});

describe("useOwnProfileForm", () => {
  // Before the year Maya graduates.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has nothing to save until something changes, and names what did", () => {
    const { result } = open();
    expect(result.current.savable).toBe(false);
    expect(result.current.unsaved).toBeUndefined();
    act(() => result.current.set("major", "Economics"));
    expect(result.current.draft.major).toBe("Economics");
    expect(result.current.savable).toBe(true);
    expect(result.current.unsaved).toBeDefined();
  });

  it("clears the whole birthday with its month, and only then", () => {
    const { result } = open();
    act(() => result.current.setMonth("5"));
    expect(result.current.draft.birthdayDay).toBe("4");
    act(() => result.current.set("birthdayYear", "2006"));
    act(() => result.current.setMonth(""));
    expect(result.current.draft).toMatchObject({
      birthdayMonth: "",
      birthdayDay: "",
      birthdayYear: "",
    });
  });

  it("writes a full phone number the way it reads, and leaves a part of one", () => {
    const { result } = open();
    act(() => result.current.typePhone("5185550117"));
    expect(result.current.draft.phone).toBe("(518) 555-0117");
    // Seven digits read as a local number only once the field is left.
    act(() => result.current.typePhone("5550142"));
    expect(result.current.draft.phone).not.toBe("555-0142");
    act(() => result.current.tidyPhone());
    expect(result.current.draft.phone).toBe("555-0142");
    act(() => result.current.typePhone("518"));
    const part = result.current.draft.phone;
    act(() => result.current.tidyPhone());
    expect(result.current.draft.phone).toBe(part);
  });

  it("says a problem on its own field once Save was pressed, and sends nothing", () => {
    const { result } = open();
    const then = { unchanged: vi.fn(), send: vi.fn() };
    act(() => result.current.set("birthdayDay", "45"));
    expect(result.current.birthdayProblem).toBeNull();
    expect(result.current.savable).toBe(true);
    act(() => result.current.submit(then));
    expect(result.current.birthdayProblem).not.toBeNull();
    expect(result.current.problemOn("major")).toBeNull();
    expect(then.send).not.toHaveBeenCalled();
    expect(then.unchanged).not.toHaveBeenCalled();
  });

  it.each([
    ["month", "birthdayMonth", ""],
    ["day", "birthdayDay", "45"],
    ["year", "birthdayYear", "1700"],
  ] as const)("says a wrong %s under Birthday", (_label, field, value) => {
    const { result } = open();
    act(() => result.current.set(field, value));
    act(() => result.current.submit({ unchanged: vi.fn(), send: vi.fn() }));
    expect(result.current.birthdayProblem).toEqual(expect.any(String));
    expect(result.current.problemOn(field)).toBe(
      result.current.birthdayProblem,
    );
  });

  it("just leaves when nothing changed, and lets the draft go", () => {
    const first = open();
    act(() => first.result.current.set("major", "Economics"));
    first.unmount();
    const { result } = open();
    act(() => result.current.set("major", MAYA.major));
    const then = { unchanged: vi.fn(), send: vi.fn() };
    act(() => result.current.submit(then));
    expect(then.unchanged).toHaveBeenCalledTimes(1);
    expect(then.send).not.toHaveBeenCalled();
    expect(waiting()).toBe(false);
  });

  it("hands over only what changed, saves it and says so", async () => {
    const { result, unmount } = open();
    act(() => result.current.set("major", "Economics"));
    const saved = vi.fn();
    const failed = vi.fn();
    await act(async () =>
      result.current.submit({
        unchanged: vi.fn(),
        send: (patch) => result.current.save(patch, { saved, failed }),
      }),
    );
    expect(update).toHaveBeenCalledWith({ major: "Economics" });
    expect(toast).toHaveBeenCalledWith({ line: OWN_PROFILE_WORDS.saved });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
    unmount();
    expect(waiting()).toBe(false);
  });

  it("saves and leaves once for two presses in the same moment", async () => {
    update.mockRejectedValueOnce({ statusCode: 500, message: "No" });
    const { result } = open();
    act(() => result.current.set("major", "Economics"));
    const send = vi.fn((patch) => result.current.save(patch, { failed }));
    const failed = vi.fn();
    const press = () => result.current.submit({ unchanged: vi.fn(), send });
    await act(async () => {
      press();
      press();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    // A save that failed, or landed, can be followed by another.
    await act(async () => press());
    await act(async () => press());
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("says it is saving while the write is on its way", () => {
    expect(open().result.current.saving).toBe(false);
    write.pending = true;
    expect(open().result.current.saving).toBe(true);
  });

  it("says why a save failed, and keeps the draft though the form had left", async () => {
    let refuse: (error: unknown) => void = () => {};
    update.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    const { result, unmount } = open();
    act(() => result.current.set("major", "Economics"));
    const failed = vi.fn();
    const saved = vi.fn();
    act(() => result.current.save({ major: "Economics" }, { saved, failed }));
    unmount();
    // Held while it is on its way, so coming back can't send it twice.
    expect(waiting()).toBe(false);
    const error = { statusCode: 500, message: "No" };
    await act(async () => refuse(error));
    expect(failed).toHaveBeenCalledWith(error, expect.any(String));
    expect(failed.mock.calls[0]![1]).not.toBe("");
    expect(saved).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    expect(waiting()).toBe(true);
  });

  it("shows City and Company by the year typed, and keeps them while cleared", () => {
    const { result } = open();
    expect(result.current.afterGraduation).toBe(false);
    act(() => result.current.set("graduationYear", "2010"));
    expect(result.current.afterGraduation).toBe(true);
    const graduate = open(profile({ current_city: "Troy" })).result;
    act(() => graduate.current.set("city", ""));
    expect(graduate.current.afterGraduation).toBe(true);
  });
});

describe("the draft Edit profile keeps", () => {
  const leaveOne = () => {
    const first = open();
    act(() => first.result.current.set("major", "Economics"));
    first.unmount();
  };

  it("comes back, says so, and may be saved as it is", () => {
    leaveOne();
    expect(waiting()).toBe(true);
    const { result } = open();
    expect(result.current.restored).toBe(true);
    expect(result.current.draft.major).toBe("Economics");
    act(() => result.current.set("major", MAYA.major));
    expect(result.current.savable).toBe(true);
  });

  it("no longer reads as restored once it is saved", async () => {
    leaveOne();
    const { result } = open();
    await act(async () =>
      result.current.save({ major: "Economics" }, { failed: vi.fn() }),
    );
    expect(result.current.restored).toBe(false);
  });

  it("starts over on the saved profile, and stays open", () => {
    leaveOne();
    const { result } = open();
    act(() => result.current.startOver());
    expect(result.current.restored).toBe(false);
    expect(result.current.draft.major).toBe(MAYA.major);
    expect(result.current.unsaved).toBeUndefined();
  });

  it("is let go when the form is abandoned", () => {
    const { result, unmount } = open();
    act(() => result.current.set("major", "Economics"));
    act(() => result.current.abandon());
    unmount();
    expect(waiting()).toBe(false);
  });

  it("follows a profile that changed meanwhile, field by field", () => {
    leaveOne();
    const { result, rerender } = open(profile({ bio: "Junior." }));
    expect(result.current.draft).toMatchObject({
      major: "Economics",
      bio: "Junior.",
    });
    rerender({ on: profile({ bio: "Senior.", major: "Economics" }) });
    expect(result.current.draft.bio).toBe("Senior.");
    expect(result.current.unsaved).toBeUndefined();
  });

  it("follows a profile that changes twice while it is open", () => {
    const { result, rerender } = open();
    rerender({ on: profile({ major: "Biology" }) });
    // A stray space on the second value is no change from it.
    act(() => result.current.set("major", "Biology "));
    rerender({ on: profile({ major: "Economics" }) });
    expect(result.current.draft.major).toBe("Economics");
  });

  it("never holds a field that wasn't really changed at its old value", () => {
    // A stray space is no change, so the field follows the profile: while
    // the form is open, and when a kept draft comes back.
    const first = open();
    act(() => first.result.current.set("major", `${MAYA.major} `));
    first.rerender({ on: profile({ major: "Biology" }) });
    expect(first.result.current.draft.major).toBe("Biology");
    first.unmount();
    dropAllKeptDrafts();

    const left = open();
    act(() => left.result.current.set("major", `${MAYA.major} `));
    left.unmount();
    const { result } = open(profile({ major: "Biology" }));
    expect(result.current.draft.major).toBe("Biology");
  });
});
