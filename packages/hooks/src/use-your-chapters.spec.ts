import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";

const list = vi.hoisted(() => ({
  data: undefined as unknown,
  error: null as unknown,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
}));
vi.mock("./use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => list,
}));

import { useYourChapters, type ChapterOpened } from "./use-your-chapters";

const member = (id: string, name: string, over: object = {}) => ({
  chapter_id: id,
  chapter: {
    id,
    name,
    university: "Cyprus-Rhodes University",
    accent_color: "#9d2235",
    ...over,
  },
});

const openChapter = vi.fn<(id: string) => Promise<ChapterOpened>>();
const open = () =>
  renderHook(() => useYourChapters({ open: openChapter })).result;
const pick = (yours: ReturnType<typeof open>, id: string) =>
  act(async () => yours.current.pick(id));

beforeEach(() => {
  openChapter.mockReset().mockResolvedValue("opened");
  list.refetch.mockReset();
  Object.assign(list, {
    data: [
      member("ktg", "Kappa Tau Gamma"),
      member("ocd", "Omega Chi Delta", { accent_color: "#2e7d32" }),
    ],
    isError: false,
    isFetching: false,
  });
});

describe("an account in several chapters", () => {
  it("has each by its name, its school and its letters", () => {
    expect(open().current.chapters).toEqual([
      expect.objectContaining({
        id: "ktg",
        name: "Kappa Tau Gamma",
        school: "Cyprus-Rhodes University",
        letters: "KT",
      }),
      expect.objectContaining({ id: "ocd", letters: "OC" }),
    ]);
  });

  it("stands at Frapp's house until one is pressed, then at that one's", async () => {
    let answer!: (opened: ChapterOpened) => void;
    openChapter.mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    const yours = open();
    expect(yours.current.house).toEqual(FRAPP_HOUSE);
    await pick(yours, "ocd");
    expect(yours.current).toMatchObject({
      picked: "ocd",
      opened: false,
      house: { place: "street", accent: "#2e7d32", letters: "OC" },
    });
    await act(async () => answer("opened"));
    expect(yours.current).toMatchObject({ picked: "ocd", opened: true });
  });

  it("opens one at a time", async () => {
    openChapter.mockReturnValueOnce(new Promise(() => undefined));
    const yours = open();
    await act(async () => {
      yours.current.pick("ktg");
      yours.current.pick("ocd");
    });
    expect(openChapter).toHaveBeenCalledExactlyOnceWith("ktg");
  });

  it("reads the list again when one refuses them, with nothing to retry", async () => {
    openChapter.mockResolvedValueOnce("refused");
    const yours = open();
    await pick(yours, "ktg");
    expect(list.refetch).toHaveBeenCalledTimes(1);
    expect(yours.current).toMatchObject({
      picked: null,
      opened: false,
      house: FRAPP_HOUSE,
      failure: { line: START_WORDS.chapterRefused, retry: false },
    });
    await act(async () => yours.current.tryAgain());
    expect(openChapter).toHaveBeenCalledTimes(1);
  });

  it("tries the same one again when it couldn't be opened", async () => {
    openChapter.mockResolvedValueOnce("failed");
    const yours = open();
    await pick(yours, "ocd");
    expect(list.refetch).not.toHaveBeenCalled();
    expect(yours.current.failure).toMatchObject({
      line: START_WORDS.chapterFailed,
      retry: true,
    });
    await act(async () => yours.current.tryAgain());
    expect(openChapter).toHaveBeenLastCalledWith("ocd");
    expect(yours.current).toMatchObject({ opened: true, failure: null });
  });

  it("says that they couldn't be read, and never that there are none", () => {
    Object.assign(list, {
      data: undefined,
      isError: true,
      error: new TypeError("Failed to fetch"),
    });
    const { current } = open();
    expect(current.chapters).toBeNull();
    current.unread!.retry();
    expect(list.refetch).toHaveBeenCalledTimes(1);
  });
});
