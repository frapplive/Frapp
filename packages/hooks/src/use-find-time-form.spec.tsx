// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import {
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
} from "@repo/chat-core/find-times";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetCreateDrafts, keptCreateDraft } from "./create-drafts";
import { useFindTimeForm, type PostFindTime } from "./use-find-time-form";

const post = vi.fn<PostFindTime>();
const onDone = vi.fn();
const onWarning = vi.fn();

function open(channelId = "c1") {
  const view = renderHook(() =>
    useFindTimeForm({ viewerId: "u1", channelId, post, onDone, onWarning }),
  );
  return {
    ...view,
    form: () => view.result.current,
    submit: () => act(async () => view.result.current.submit()),
    change: (next: Parameters<typeof view.result.current.change>[0]) =>
      act(() => view.result.current.change(next)),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({ ok: true });
});
afterEach(() => forgetCreateDrafts());

describe("the Find a time form", () => {
  it("makes the event once answers are in, unless whoever posts it asks first", async () => {
    const first = open();
    await first.change({ title: "Exec dinner" });
    await first.submit();
    expect(post.mock.calls[0]![0].payload).toMatchObject({
      title: "Exec dinner",
      on_end: "make",
    });
    expect(onDone).toHaveBeenCalledOnce();
    first.unmount();

    const second = open("c2");
    await second.change({ title: "Exec dinner", onEnd: "ask" });
    await second.submit();
    expect(post.mock.calls[1]![0].payload.on_end).toBe("ask");
  });

  it("says what is missing, and forgets it once something changes", async () => {
    const { form, submit, change } = open();
    expect(form().unmet).toBe(FIND_TIME_FORM_WORDS.titleNeeded);
    await submit();
    expect(post).not.toHaveBeenCalled();
    expect(form().problems.title).toBeTruthy();
    change({ title: "Exec dinner" });
    expect(form().problems).toEqual({});
    expect(form().unmet).toBeNull();
  });

  it("adds and takes out times between the fewest and the most", () => {
    const { form } = open();
    expect(form().draft.times).toHaveLength(FIND_TIME_OPTIONS_MIN);
    expect(form().removeTime).toBeNull();
    while (form().addTime) act(() => form().addTime!());
    expect(form().draft.times).toHaveLength(FIND_TIME_OPTIONS_MAX);
    const [first, second] = form().draft.times;
    act(() => form().removeTime!(first!.key));
    expect(form().draft.times[0]).toEqual(second);
    expect(form().addTime).not.toBeNull();
    act(() => form().setTime(second!.key, { time: "18:30" }));
    expect(form().draft.times[0]).toEqual({ ...second, time: "18:30" });
  });

  it("keeps one draft for the conversation while the form is away", () => {
    const first = open();
    first.change({ title: "Exec dinner" });
    first.unmount();
    expect(keptCreateDraft("u1", "c1", "find_time")).toMatchObject({
      title: "Exec dinner",
    });
    expect(open().form().draft.title).toBe("Exec dinner");
    expect(open("c2").form().draft.title).toBe("");
  });

  it("stays open with the reason when it couldn't post", async () => {
    post.mockResolvedValue({ ok: false, error: "" });
    const { form, submit, change } = open();
    change({ title: "Exec dinner" });
    await submit();
    expect(onDone).not.toHaveBeenCalled();
    expect(form().draft.title).toBe("Exec dinner");
    expect(form().kept.failure?.line).toBe(FIND_TIME_FORM_WORDS.failed);
  });

  it("closes, and passes on the warning, when it posted but wasn't all saved", async () => {
    post.mockResolvedValue({ ok: true, warning: "Not saved here." });
    const { submit, change } = open();
    change({ title: "Exec dinner" });
    await submit();
    expect(onWarning).toHaveBeenCalledWith("Not saved here.");
    expect(onDone).toHaveBeenCalledOnce();
  });
});
