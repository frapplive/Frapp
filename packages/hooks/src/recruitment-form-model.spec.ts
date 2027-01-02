import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import { useInterestQuestionDraft } from "./recruitment-form-model";
import { NEW_QUESTION, useInterestFormEditor } from "./recruitment-settings";
import { createHookWrapper } from "./test-utils";
import type { InterestFormQuestion } from "./use-interest-form";

/**
 * A question of the sign-up form, for web's page and the phone's: what is on
 * its way to the server is in the list, and no one's words are written over.
 */

const MAJOR: InterestFormQuestion = {
  id: "major",
  type: "short_answer",
  title: "Major",
  required: false,
};
const view = (questions: InterestFormQuestion[]) => ({
  offered: true,
  labels: [],
  form: { id: "f1", path: "/f/abc", questions },
});

/** The form's page, whose saves answer when they are told to. */
async function setup() {
  let stored = [MAJOR];
  const answers: ((saved: boolean) => void)[] = [];
  const PATCH = vi.fn(
    (
      _path: string,
      { body }: { body: { questions: InterestFormQuestion[] } },
    ) =>
      new Promise((resolve) =>
        answers.push((saved) => {
          if (saved) stored = body.questions;
          resolve(
            saved
              ? { data: view(stored) }
              : { error: { statusCode: 500, message: "boom" } },
          );
        }),
      ),
  );
  const GET = async (path: string) => ({
    data: path.endsWith("/permissions") ? { permissions: ["*"] } : view(stored),
  });
  const wrapper = createHookWrapper({
    client: { GET, PATCH },
    chapterId: "c1",
    userId: "me",
  });
  const tell = vi.fn();
  const list = renderHook(() => useInterestFormEditor({ tell }), { wrapper });
  await waitFor(() => expect(list.result.current.questions).toHaveLength(1));
  return {
    tell,
    /** How many saves were sent. */
    sends: () => PATCH.mock.calls.length,
    stored: () => stored.map(({ title }) => title),
    titles: () => list.result.current.questions.map(({ title }) => title),
    /** Opens a question's page over the list. */
    open: (item: string) =>
      renderHook(
        () => {
          const editor = useInterestFormEditor({ tell });
          return useInterestQuestionDraft(item, editor, false);
        },
        { wrapper },
      ),
    /** Answers the save that is out now. */
    answer: async (saved: boolean) => {
      await waitFor(() => expect(answers.length).toBeGreaterThan(0));
      await act(async () => answers.shift()!(saved));
    },
  };
}

type Page = ReturnType<Awaited<ReturnType<typeof setup>>["open"]>;
/** Types over what the question says, and leaves the field. */
function write(page: Page, title: string) {
  act(() => page.result.current.setTitle(title));
  act(() => page.result.current.leaveField());
}
const said = (page: Page) => ({
  title: page.result.current.draft?.title,
  restored: page.result.current.restored,
});
const EMPTY = { title: "", restored: false };

describe("a question on its way to the server", () => {
  beforeEach(dropAllKeptDrafts);

  it("is in the list, and the next one added opens empty beside it", async () => {
    const form = await setup();
    const first = form.open(NEW_QUESTION);
    write(first, "First");
    first.unmount();
    await waitFor(() => expect(form.titles()).toEqual(["Major", "First"]));

    const second = form.open(NEW_QUESTION);
    expect(said(second)).toEqual(EMPTY);
    write(second, "Second");
    second.unmount();
    await waitFor(() =>
      expect(form.titles()).toEqual(["Major", "First", "Second"]),
    );
    await form.answer(true);
    expect(form.titles()).toEqual(["Major", "First", "Second"]);
    await form.answer(true);
    await waitFor(() =>
      expect(form.stored()).toEqual(["Major", "First", "Second"]),
    );
    expect(said(form.open(NEW_QUESTION))).toEqual(EMPTY);
  });

  it("is restored when its save failed, whatever was typed in the next one", async () => {
    const form = await setup();
    const first = form.open(NEW_QUESTION);
    write(first, "First");
    first.unmount();
    const second = form.open(NEW_QUESTION);
    act(() => second.result.current.setTitle("Second"));
    await form.answer(false);
    await waitFor(() => expect(form.titles()).toEqual(["Major"]));
    expect(said(second).title).toBe("Second");
    write(second, "Second");
    await form.answer(true);
    await waitFor(() => expect(form.stored()).toEqual(["Major", "Second"]));
    second.unmount();

    const again = form.open(NEW_QUESTION);
    expect(said(again)).toEqual({ title: "First", restored: true });
    // Discarded, it is another question from here on.
    const { id } = again.result.current.draft!;
    act(() => again.result.current.discard());
    expect(said(again)).toEqual(EMPTY);
    expect(again.result.current.draft!.id).not.toBe(id);
    again.unmount();
    expect(said(form.open(NEW_QUESTION))).toEqual(EMPTY);
  });

  it("is thrown away by Discard, which sends nothing", async () => {
    const form = await setup();
    const failed = form.open(MAJOR.id);
    write(failed, "Major and year");
    failed.unmount();
    await form.answer(false);
    await waitFor(() => expect(form.tell).toHaveBeenCalled());

    const page = form.open(MAJOR.id);
    expect(said(page)).toEqual({ title: "Major and year", restored: true });
    act(() => page.result.current.setTitle("Major, year and hometown"));
    act(() => page.result.current.leaveField(true));
    act(() => page.result.current.discard());
    expect(said(page)).toEqual({ title: "Major", restored: false });
    // What the form has already isn't sent again.
    act(() => page.result.current.leaveField());
    expect(form.titles()).toEqual(["Major"]);
    expect(form.sends()).toBe(1);
  });

  it("opens from the list as it was sent, and is changed there", async () => {
    const form = await setup();
    const first = form.open(NEW_QUESTION);
    write(first, "First");
    const { id } = first.result.current.draft!;
    first.unmount();
    const opened = form.open(id);
    expect(said(opened)).toEqual({ title: "First", restored: false });
    write(opened, "First name");
    await form.answer(true);
    await form.answer(true);
    await waitFor(() => expect(form.stored()).toEqual(["Major", "First name"]));
  });

  it("is saved when its page goes away with the cursor still in it", async () => {
    const form = await setup();
    const page = form.open(MAJOR.id);
    write(page, "Major and year");
    act(() => page.result.current.setTitle("Major, year and hometown"));
    page.unmount();
    await form.answer(true);
    await form.answer(true);
    await waitFor(() =>
      expect(form.stored()).toEqual(["Major, year and hometown"]),
    );
    expect(said(form.open(MAJOR.id))).toEqual({
      title: "Major, year and hometown",
      restored: false,
    });
  });

  it("is sent by no page that was only looked at, left unready or discarded", async () => {
    const form = await setup();
    const unready = form.open(MAJOR.id);
    act(() => unready.result.current.setTitle(""));
    unready.unmount();
    const looked = form.open(MAJOR.id);
    expect(said(looked)).toEqual({ title: "", restored: true });
    looked.unmount();
    const discarded = form.open(MAJOR.id);
    act(() => discarded.result.current.setTitle("Major and year"));
    act(() => discarded.result.current.discard());
    discarded.unmount();
    expect(form.sends()).toBe(0);
  });

  it("leaves a newer change alone when an older page's save answers", async () => {
    const form = await setup();
    const first = form.open(MAJOR.id);
    write(first, "Major and year");
    first.unmount();
    const second = form.open(MAJOR.id);
    act(() => second.result.current.setTitle("Major, year and hometown"));
    await form.answer(false);
    await waitFor(() => expect(form.tell).toHaveBeenCalled());
    expect(said(form.open(MAJOR.id)).title).toBe("Major, year and hometown");
  });
});
