import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetAwayStretches } from "@repo/hooks";
import { AWAY_AFTER_MS } from "@repo/validation";

/**
 * The phone's side of "While you were away" (#8298): being anywhere in Frapp
 * is being here. When there is a stretch to show is `useAwayStretch`'s own
 * spec.
 */
const phone = vi.hoisted(() => ({
  store: new Map<string, string>(),
  change: null as ((state: string) => void) | null,
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    AppState: {
      currentState: "active",
      addEventListener: (_: string, listener: (state: string) => void) => {
        phone.change = listener;
        return { remove: () => undefined };
      },
    },
  };
});
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => phone.store.get(key) ?? null,
    setItem: async (key: string, value: string) =>
      void phone.store.set(key, value),
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useActiveChapterId: () => "ch",
}));
vi.mock("../ask/report-answer-sheet", () => ({
  ReportAnswerSheet: () => null,
}));

import { ReportAnswerSheet } from "../ask/report-answer-sheet";
import { AwayHostProvider, useAway } from "./away-host";

const KEY = "frapp.chat.lastVisit.me.ch";
const seen = vi.fn<(away: ReturnType<typeof useAway>) => void>();
const latest = () => seen.mock.lastCall?.[0];
function Probe() {
  seen(useAway());
  return null;
}
let tree: ReactTestRenderer | null = null;
const open = () =>
  act(async () => {
    tree = create(
      <AwayHostProvider>
        <Probe />
      </AwayHostProvider>,
    );
  });

beforeEach(() => {
  seen.mockClear();
  forgetAwayStretches();
  phone.store.clear();
});
afterEach(() => {
  act(() => tree?.unmount());
  vi.useRealTimers();
});

it("counts hours on any screen as time here, not only on Channels", async () => {
  vi.useFakeTimers();
  await open();
  // Nothing here says which tab is in front: a day on Calendar is a visit.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AWAY_AFTER_MS + 60_000);
  });
  await act(async () => phone.change?.("background"));
  await act(async () => phone.change?.("active"));
  expect(latest()?.hold.stretch).toBeNull();
});

it("finds a night in the background on the way back", async () => {
  await open();
  await act(async () => phone.change?.("background"));
  const since = Date.now() - AWAY_AFTER_MS - 1;
  phone.store.set(KEY, String(since));
  await act(async () => phone.change?.("active"));
  expect(latest()?.hold.stretch?.since).toBe(since);
});

it("holds a report over the card it came from, until it closes", async () => {
  await open();
  const onReported = vi.fn();
  act(() =>
    latest()?.report({ summaryId: "s1", receipt: "sealed", onReported }),
  );
  const sheet = tree!.root.findByType(ReportAnswerSheet);
  expect(sheet.props).toMatchObject({
    subject: "chat_summary",
    askId: "s1",
    receipt: "sealed",
    onReported,
  });
  act(() => sheet.props.onClose());
  expect(tree!.root.findAllByType(ReportAnswerSheet)).toHaveLength(0);
});
