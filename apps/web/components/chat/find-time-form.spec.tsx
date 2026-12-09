import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FindTimeForm } from "./find-time-form";
import {
  addFindTimeRow,
  emptyFindTimeDraft,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";

// Monday, November 30 2026, 9:00 local.
const NOW = new Date(2026, 10, 30, 9, 0);

function renderForm(draft: FindTimeFormDraft = emptyFindTimeDraft(NOW)) {
  const onPost = vi.fn().mockResolvedValue({ ok: true });
  const onDone = vi.fn();
  const onDraftChange = vi.fn();
  render(
    <FindTimeForm
      initialDraft={draft}
      onDraftChange={onDraftChange}
      onPost={onPost}
      onDone={onDone}
      onDiscard={vi.fn()}
      now={() => NOW}
    />,
  );
  return { onPost, onDone, onDraftChange };
}

describe("emptyFindTimeDraft (#6335)", () => {
  it("starts on three evenings from tomorrow at 7 PM, an hour long, closing in three days", () => {
    const draft = emptyFindTimeDraft(NOW);
    expect(draft.times.map(({ date, time }) => `${date} ${time}`)).toEqual([
      "2026-12-01 19:00",
      "2026-12-02 19:00",
      "2026-12-03 19:00",
    ]);
    expect(draft.durationMinutes).toBe(60);
    expect(draft.closes).toBe("3d");
    expect(addFindTimeRow(draft, NOW).times[3]).toMatchObject({
      date: "2026-12-04",
      time: "19:00",
    });
  });
});

describe("FindTimeForm (#6335)", () => {
  it("names a missing title under its field and focuses it, posting nothing", async () => {
    const user = userEvent.setup();
    const { onPost } = renderForm();
    await user.click(screen.getByRole("button", { name: "Post Find a time" }));
    expect(screen.getByText("Add a title.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveFocus();
    expect(onPost).not.toHaveBeenCalled();
  });

  it("names a time listed twice under its row and focuses that row", async () => {
    const user = userEvent.setup();
    const draft = emptyFindTimeDraft(NOW);
    draft.title = "Formal planning";
    draft.times[2] = { ...draft.times[2]!, date: draft.times[0]!.date };
    const { onPost } = renderForm(draft);
    await user.click(screen.getByRole("button", { name: "Post Find a time" }));
    expect(
      screen.getByText("This time is already listed."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Time 3 date")).toHaveFocus();
    expect(onPost).not.toHaveBeenCalled();
  });

  it("keeps three times at least and eight at most", async () => {
    const user = userEvent.setup();
    renderForm();
    expect(
      screen.getByRole("button", { name: "Remove time 1" }),
    ).toBeDisabled();
    for (let i = 0; i < 5; i += 1) {
      await user.click(screen.getByRole("button", { name: "+ Add time" }));
    }
    expect(screen.getByLabelText("Time 8 date")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Add time" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove time 8" }));
    expect(screen.queryByLabelText("Time 8 date")).toBeNull();
  });

  it("posts the card with each time as an instant, the length and the close time", async () => {
    const user = userEvent.setup();
    const { onPost, onDone, onDraftChange } = renderForm();
    await user.type(screen.getByLabelText("Title"), "Formal planning");
    await user.type(screen.getByLabelText("Details"), "Bring quotes");
    expect(onDraftChange).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Post Find a time" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const card = onPost.mock.calls[0]![0];
    expect(card.content).toBe("Formal planning");
    expect(card.payload).toMatchObject({
      title: "Formal planning",
      note: "Bring quotes",
      duration_minutes: 60,
      closes_at: new Date(NOW.getTime() + 3 * 24 * 60 * 60_000).toISOString(),
    });
    expect(
      card.payload.options.map((o: { starts_at: string }) => o.starts_at),
    ).toEqual([
      new Date(2026, 11, 1, 19, 0).toISOString(),
      new Date(2026, 11, 2, 19, 0).toISOString(),
      new Date(2026, 11, 3, 19, 0).toISOString(),
    ]);
  });

  it("keeps the draft and says why when the post fails", async () => {
    const user = userEvent.setup();
    const draft = emptyFindTimeDraft(NOW);
    draft.title = "Formal planning";
    const onPost = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "Couldn't post Find a time." });
    const onDone = vi.fn();
    render(
      <FindTimeForm
        initialDraft={draft}
        onPost={onPost}
        onDone={onDone}
        onDiscard={vi.fn()}
        now={() => NOW}
      />,
    );
    await act(async () => {
      await user.click(
        screen.getByRole("button", { name: "Post Find a time" }),
      );
    });
    expect(
      await screen.findByText("Couldn't post Find a time."),
    ).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Title")).toHaveValue("Formal planning");
  });
});
