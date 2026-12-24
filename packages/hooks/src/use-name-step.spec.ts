import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NICKNAME_COPY } from "@repo/validation";

const api = vi.hoisted(() => ({
  account: {} as Record<string, unknown>,
  nicknames: undefined as
    { enabled: boolean; nickname: string | null } | undefined,
  reading: false,
  update: vi.fn(),
  nickname: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock("./use-user", () => ({
  useCurrentUser: () => api.account,
  useUpdateUser: () => ({ mutateAsync: api.update }),
}));
vi.mock("./use-nickname", () => ({
  useOwnNickname: () => ({
    data: api.nicknames,
    isLoading: api.reading,
    failureCount: 0,
  }),
  useSetOwnNickname: () => ({ mutateAsync: api.nickname }),
}));

import { useNameStep } from "./use-name-step";

/**
 * The step that asks who you are. The boxes' own rules are
 * `name-boxes.spec.ts`'s; this is which account they are of, and what is kept
 * of it as the step opened.
 */
const account = (over: Record<string, unknown> | null) => {
  api.account = {
    data: over ? { id: "u-casey", display_name: null, ...over } : undefined,
    isError: false,
    error: null,
    refetch: api.refetch,
  };
};
const open = () => renderHook(() => useNameStep());
type Open = ReturnType<typeof open>;
const type = ({ result }: Open, first: string, last: string) => {
  act(() => result.current.type("first", first));
  act(() => result.current.type("last", last));
};

beforeEach(() => {
  api.nicknames = undefined;
  api.reading = false;
  for (const call of [api.update, api.nickname]) {
    call.mockReset().mockResolvedValue(undefined);
  }
  api.refetch.mockReset();
  account({});
});

it("waits for the account, then starts from the name it has", () => {
  account(null);
  const step = open();
  expect(step.result.current).toMatchObject({ known: false, ready: false });
  account({ display_name: "Casey Rowe" });
  step.rerender();
  expect(step.result.current).toMatchObject({
    known: true,
    asks: true,
    ready: true,
    name: { first: "Casey", last: "Rowe" },
  });
});

it("says which box to go to while one of them isn't a name yet", () => {
  const step = open();
  expect(step.result.current.unfinished).toBe("first");
  type(step, "Casey", "");
  expect(step.result.current.unfinished).toBe("last");
  type(step, "", "Rowe");
  expect(step.result.current.unfinished).toBe("first");
  type(step, "Casey", "Rowe");
  expect(step.result.current.unfinished).toBeNull();
});

it("saves both halves, which is what confirms the name", async () => {
  const step = open();
  type(step, " Casey ", "Rowe");
  await act(async () => expect(await step.result.current.save()).toBe(true));
  expect(api.update).toHaveBeenCalledWith({
    first_name: "Casey",
    last_name: "Rowe",
  });
});

it("stays, and says why, when it couldn't be saved", async () => {
  api.update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const step = open();
  type(step, "Casey", "Rowe");
  await act(async () => expect(await step.result.current.save()).toBe(false));
  expect(step.result.current.failure).toMatchObject({ retry: true });
});

it("doesn't ask for a name that is theirs already", async () => {
  account({ display_name: "Casey Rowe", display_name_locked: true });
  const { result } = open();
  expect(result.current).toMatchObject({
    asks: false,
    ready: true,
    shown: "Casey Rowe",
  });
  await act(async () => expect(await result.current.save()).toBe(true));
  expect(api.update).not.toHaveBeenCalled();
});

it("keeps asking once saving has locked the name, so nothing jumps under the press", () => {
  const step = open();
  type(step, "Casey", "Rowe");
  account({ display_name: "Casey Rowe", display_name_locked: true });
  step.rerender();
  expect(step.result.current.asks).toBe(true);
});

it("offers to keep an old name as the nickname, and saves it as one (#8231)", async () => {
  account({ display_name: "Spitter" });
  api.nicknames = { enabled: true, nickname: null };
  const step = open();
  type(step, "Casey", "Rowe");
  expect(step.result.current.keepOld?.label).toBe(
    NICKNAME_COPY.keepOld("Spitter"),
  );
  await act(async () => void (await step.result.current.save()));
  expect(api.nickname).toHaveBeenCalledWith("Spitter");
});

it("keeps the old name's place from the start, so the boxes never move under what is typed", async () => {
  account({ display_name: "Spitter" });
  api.reading = true;
  const step = open();
  // Nothing is typed before it is known what the step has on it.
  expect(step.result.current.known).toBe(false);
  api.reading = false;
  api.nicknames = { enabled: true, nickname: null };
  step.rerender();
  expect(step.result.current).toMatchObject({
    known: true,
    keepOld: { offered: false },
  });
  type(step, "Casey", "Rowe");
  expect(step.result.current.keepOld).toMatchObject({ offered: true });
  type(step, "Spitter", "");
  expect(step.result.current.keepOld).toMatchObject({ offered: false });
  type(step, "Spitter", "Lane");
  await act(async () => void (await step.result.current.save()));
  expect(api.nickname).not.toHaveBeenCalled();
});

it("has no place for a name that could be no nickname, nor one read too late", () => {
  account({ display_name: "Spitter" });
  const step = open();
  api.nicknames = { enabled: true, nickname: null };
  step.rerender();
  expect(step.result.current.keepOld).toBeNull();
  account({ display_name: "Member" });
  expect(open().result.current.keepOld).toBeNull();
});

it("says an account that couldn't be read, and reads it again", () => {
  api.account = {
    data: undefined,
    isError: true,
    error: new TypeError("Failed to fetch"),
    refetch: api.refetch,
  };
  const { result } = open();
  expect(result.current).toMatchObject({ known: false, ready: false });
  expect(result.current.failure).toMatchObject({ retry: true });
  result.current.readAgain!();
  expect(api.refetch).toHaveBeenCalledTimes(1);
});

it("tells the funnel what was answered, and never the name", () => {
  account({ display_name: "Casey Rowe", avatar_url: null });
  const step = open();
  const same = step.result.current.answered(false);
  type(step, "Casey", "Lane");
  const changed = step.result.current.answered(true);
  expect(same).not.toEqual(changed);
  for (const told of [same, changed]) {
    expect(JSON.stringify(told)).not.toMatch(/Casey|Rowe|Lane/);
  }
});
